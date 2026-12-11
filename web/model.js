// What the page shows, built from the Lossproof core (no DOM here).
// Give it a `run` from src/engine/wasm-memory.js (web/worker.js) or src/engine/wasm-node.js (checks under Node).
import { SERVICES, getService } from '../src/catalog/index.js';
import { init, defaultHeld, listItems, listWays, listRoots } from '../src/core/store.js';
import { syncCatalog, catalogData } from '../src/core/setup.js';
import { questionsFor, scenario, worstQuick, worst, waysOf, keystone } from '../src/core/whatif.js';
import { suggest, cascade, falls } from '../src/core/cascade.js';
import { exportDump } from '../src/core/portable.js';
import { Q } from '../src/core/queries.js';
import { WORDS } from './words.js';

export const DEFAULT_SERVICES = ['google', 'apple', 'microsoft', 'github', '1password', 'slack', 'bank'];
export const LOSABLE = ['phone', 'computer'];

/** 'ja' or 'en' (anything else). */
export const langOf = (lang) => (lang === 'ja' ? 'ja' : 'en');
// The Japanese text when asked for and set, else the English.
const pick = (lang, en, ja) => (lang === 'ja' && ja ? ja : en);

/** Short display name of a service (account ids are service ids). */
export function shortName(id, lang = 'en') {
  const short = WORDS[langOf(lang)].short;
  if (short[id]) return short[id];
  try {
    const s = getService(id);
    return pick(lang, s.name, s.name_ja);
  } catch {
    return id;
  }
}

/** Every service for the pick screen, in catalog order. */
export const PICKABLE = SERVICES.map((s) => ({ id: s.id, name: shortName(s.id) }));

/** Keep only known service ids, in catalog order. */
export function cleanServices(ids) {
  const want = new Set(ids);
  return SERVICES.map((s) => s.id).filter((id) => want.has(id));
}

/** Keep only answers that the questions for these services offer, in question order. */
export function cleanAnswers(services, answers) {
  const given = answers && typeof answers === 'object' ? answers : {};
  const out = {};
  for (const q of questionsFor(services)) {
    const value = Object.hasOwn(given, q.id) ? given[q.id] : undefined;
    if (q.options.some((o) => o.id === value)) out[q.id] = value;
  }
  return out;
}

/**
 * Keep only ids of things a person can say they have for these services, in catalog order:
 * an item they do not hold by default (a security key, backup codes), or a way that can be turned on
 * and that no question decides (the questions have their own "if" rows).
 */
export function cleanHave(services, have) {
  const want = new Set(Array.isArray(have) ? have : []);
  const { items, ways } = catalogData(services);
  const into = new Set(ways.map((w) => w.of));
  const decided = new Set(questionsFor(services).flatMap((q) => q.options.flatMap((o) => o.on)));
  return [
    ...items.filter((i) => i.have === false && i.kind !== 'factor' && !into.has(i.id)).map((i) => i.id),
    ...ways.filter((w) => w.addable === true && !decided.has(w.id)).map((w) => w.id)
  ].filter((id) => want.has(id));
}

/**
 * How an item is called in a sentence ("your …"). Brand names keep their capitals.
 * @param {{ id: string, kind?: string, name?: string, name_ja?: string }} item
 * @param {'en'|'ja'} [lang]
 */
export function itemName(item, lang = 'en') {
  const { id } = item;
  const W = WORDS[langOf(lang)];
  if (W.items[id]) return W.items[id];
  if (item.kind === 'account') return W.account(shortName(id, lang));
  const m = /^([^.]+)\.(password|codes|code)$/.exec(id);
  if (m) return (m[2] === 'password' ? W.password : W.codes)(shortName(m[1], lang));
  return (pick(lang, item.name, item.name_ja) ?? id).replace(/\s*\([^)]*\)/g, '').replace(/^Your /, '').trim();
}

/** The same name as it stands on its own (first letter capital). */
export function itemLabel(item, lang = 'en') {
  const n = itemName(item, lang);
  return n.charAt(0).toUpperCase() + n.slice(1);
}

// The drawing of each thing on the page; any other thing gets the key.
const ART = { phone: 'phone', computer: 'laptop', number: 'sim', idcard: 'id', seckey: 'seckey', inbox: 'envelope', passwords: 'key' };
const STATUS = { now: 'now', later: 'later', never: 'gone' };
const RANK = { gone: 0, later: 1, now: 2 };
const LONGEST_WAIT = 40; // a longer wait is written "after a wait"
const A_WAIT = 'a wait'; // a wait with no phrase to write: the clock on the tile already says it
const WHY_FIRST = 64; // stopping paths the why query is asked for first; twice as many while a way has none
const WHY_MOST = 4096;

/** Statuses as the page names them. */
const shown = (accounts) => accounts.map((a) => ({ id: a.id, status: STATUS[a.status] }));

/** Accounts better off in `after` than in `before`, with their status in `after`. */
function rescued(before, after) {
  const was = new Map(before.map((a) => [a.id, a.status]));
  return after.filter((a) => RANK[a.status] > RANK[was.get(a.id)]);
}

/** Worse first: more accounts gone, then more that wait. */
const badness = (accounts) => {
  const n = (st) => accounts.filter((a) => a.status === st).length;
  return [n('gone'), n('later')];
};
const worseThan = (a, b) => {
  const [x, y] = [badness(a), badness(b)];
  return x[0] - y[0] || x[1] - y[1];
};

/**
 * The model over one database. Results are remembered per input.
 * @param {(query: string, params?: object) => { rows: any[] }} run
 */
export function createModel(run) {
  init(run);
  let synced = '';
  const cache = new Map(); // full results
  const quicks = new Map(); // quick results, until the full one is known
  const reasons = new Map(); // reason lines
  let ways = []; // every way, refreshed after each sync
  let waysById = new Map();
  let items = new Map();
  let missing = new Set(); // roots the person does not hold by default

  function sync(services) {
    const key = services.join(',');
    if (key === synced) return;
    syncCatalog(run, { services });
    synced = key;
    cache.clear();
    quicks.clear();
    reasons.clear();
    ways = listWays(run);
    waysById = new Map(ways.map((w) => [w.id, w]));
    items = new Map(listItems(run).map((i) => [i.id, i]));
    missing = new Set(listRoots(run).filter((r) => !r.have).map((r) => r.id));
  }

  /**
   * Something the person says they have, as suggest offers it: hold the item and turn on the ways that need it
   * (and no other item they lack), or turn on the one way.
   */
  function candidateFor(id) {
    if (waysById.has(id)) return { type: 'way', id, add: [], ways: [id] };
    return {
      type: 'item',
      id,
      add: [id],
      ways: ways.filter((w) => w.addable === true && w.needs.includes(id) && !w.needs.some((n) => n !== id && missing.has(n))).map((w) => w.id)
    };
  }

  /** What the person holds and has turned on, before any answer. */
  function startOf({ lost, have }) {
    const cands = have.map(candidateFor);
    const add = [...new Set(cands.flatMap((c) => c.add))];
    const extra = [...new Set(cands.flatMap((c) => c.ways))];
    const held = [...new Set([...defaultHeld(run).filter((id) => !lost.includes(id)), ...add])];
    return { held, extra, add };
  }

  /** The scene for an answer to every question, plus what the person has. */
  function sceneOf(services, start, answers) {
    const sc = scenario({ questions: questionsFor(services), answers });
    return {
      held: [...new Set([...start.held, ...sc.have])],
      extra: [...new Set([...sc.extra, ...start.extra])],
      off: sc.off.filter((w) => !start.extra.includes(w)) // what the person turned on wins over the answers
    };
  }

  /** Cleaned input and the cache key of its scene. */
  function clean(input) {
    const services = cleanServices(input.services);
    sync(services);
    const answers = cleanAnswers(services, input.answers);
    const have = cleanHave(services, input.have);
    const lost = LOSABLE.filter((x) => (input.lost || []).includes(x)); // in one order, so pressing in another order hits the cache
    const lang = langOf(input.lang);
    // how many rows not yet pressed to work out: a number, or every one (the page asks for a few until "Show more")
    const rows = Number.isInteger(input.rows) && input.rows > 0 ? input.rows : null;
    const key = JSON.stringify([services, lost, answers, have, lang, rows]);
    return { key, args: { services, lost, answers, have, lang, rows } };
  }

  /**
   * Everything the page shows, its sentences in `lang` ('en' when not given). Unanswered questions take their
   * worst answer; `ifs` are the rows that would make it better.
   * @param {{ services: string[], lost: string[], answers: Record<string,string>, have: string[], picked: string|null, lang?: 'en'|'ja' }} input
   */
  function result(input) {
    const { key, args } = clean(input);
    if (!cache.has(key)) cache.set(key, fullResult(args));
    quicks.delete(key);
    return withReason(key, 'full', cache.get(key), input.picked);
  }

  /**
   * What result gives, from a quick search for the worst answers, so the page can draw a new scene right away:
   * `partial: true` and `ifs: null`. Once result has run for this input, its full result is given instead.
   * @param {Parameters<typeof result>[0]} input
   */
  function quick(input) {
    const { key, args } = clean(input);
    if (cache.has(key)) return withReason(key, 'full', cache.get(key), input.picked);
    if (!quicks.has(key)) quicks.set(key, quickResult(args));
    return withReason(key, 'quick', quicks.get(key), input.picked);
  }

  // the reason line is worked out on its own, so pressing a tile does not redo the rest
  function withReason(key, kind, core, picked) {
    const id = picked && core.view.accounts.some((a) => a.id === picked) ? picked : null;
    if (!id) return { ...core.view, reason: null };
    const rkey = key + '|' + kind + '|' + id;
    if (!reasons.has(rkey)) reasons.set(rkey, reasonFor(id, core.scene, core.lang));
    return { ...core.view, reason: reasons.get(rkey) };
  }

  function quickResult(args) {
    const start = startOf(args);
    const w = worstQuick(run, { services: args.services, held: start.held, answers: args.answers, extra: start.extra });
    // "at worst" when the full result will have a row for a question left open (the first one found is enough)
    const atWorst = args.lost.length > 0 && !answerRows(args.services, args.answers, w).next().done;
    return build(args, start, w, { ifs: null, more: false, atWorst });
  }

  /** Each other answer to a question left open that makes some account better than the worst answers `w` do. */
  function* answerRows(services, answers, w) {
    const now = shown(w.accounts);
    if (now.every((a) => a.status === 'now')) return;
    for (const q of questionsFor(services)) {
      if (answers[q.id] !== undefined) continue;
      for (const o of q.options) {
        if (o.id === w.answers[q.id] || !w.mayHelp(q.id, o.id)) continue;
        const list = rescued(now, shown(w.assess({ ...w.answers, [q.id]: o.id })));
        if (list.length) yield { q, o, list };
      }
    }
  }

  function fullResult(args) {
    const start = startOf(args);
    const w = worst(run, { services: args.services, held: start.held, answers: args.answers, extra: start.extra });
    const found = args.lost.length ? ifsFor(args, start, w) : { rows: [], more: false, open: false };
    return build(args, start, w, { ifs: found.rows, more: found.more, atWorst: found.open });
  }

  /** The page for the worst answers `w`. */
  function build({ services, lost, answers, have, lang }, start, w, { ifs, more, atWorst }) {
    const W = WORDS[lang];
    const scene = sceneOf(services, start, w.answers);

    // the one thing most accounts hang on in this scene; shown only once something is lost.
    // A password kept in the head is passed over: it cannot be lost here, so naming it tells the person nothing.
    const ks = keystone(run, scene).find((k) => k.kind !== 'secret') ?? null;
    let others = ks ? ks.accounts.filter((a) => a !== ks.id).length : 0;
    const shown = ks && lost.length && others ? ks.id : null;
    // a keystone is at hand, so the phone or the laptop as keystone is a thing you could still lose: say what that does,
    // at worst, as the page will say once it is pressed
    const warn = LOSABLE.includes(shown);
    if (warn) {
      const both = worstQuick(run, { services, held: start.held.filter((id) => id !== shown), answers, extra: start.extra, from: w.answers });
      const gone = new Set(w.accounts.filter((a) => a.status === 'never').map((a) => a.id));
      others = Math.max(others, both.accounts.filter((a) => a.status === 'never' && !gone.has(a.id)).length);
    }
    const keyNote = warn ? W.keyWarn(others) : W.keyNote(others);

    // what opens right away, worked out once something is lost (the waits and the order of closing read it)
    const openNow = lost.length ? cascade(run, { held: scene.held, extra: scene.extra, off: scene.off, allowSlow: false }).open : null;
    const waitOf = laterWaits(scene, lang, openNow);
    // The keystone's own wait is written once, next to it. A tile repeats neither that nor the plain "a wait"
    // (the clock already says so).
    const keyWait = shown ? waitOf(shown) : null;
    const noteOf = (id) => {
      const wait = waitOf(id);
      return !wait || wait === A_WAIT || wait === keyWait ? null : W.waitNote(wait);
    };
    const order = new Map(services.map((id, k) => [id, k]));
    const pulled = openNow ? pulledBy(scene, lost, openNow, w.accounts) : new Map();
    const accounts = w.accounts
      .map((a) => ({
        id: a.id,
        name: shortName(a.id, lang),
        status: STATUS[a.status],
        note: a.status === 'later' ? noteOf(a.id) : null,
        keystone: a.id === shown ? keyNote : null,
        // what took it down, and how many steps from a lost thing (accounts that are not open right away);
        // with two things lost, each one that would by itself bring the account back
        by: pulled.get(a.id)?.by ?? null,
        step: pulled.get(a.id)?.step ?? null,
        roots: pulled.get(a.id)?.roots ?? []
      }))
      .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));

    // The phone and the laptop, then the keystone when it is a thing. What the person says they have is not
    // drawn here: the pressed row says it, and a drawing added above would push that row away from the finger.
    const thingIds = [...LOSABLE];
    if (shown && items.get(shown)?.kind !== 'account' && !thingIds.includes(shown)) thingIds.push(shown);
    const things = thingIds.map((id) => ({
      id,
      name: W.things[id] ?? itemLabel(items.get(id) ?? { id }, lang),
      art: ART[id] ?? 'key',
      lost: lost.includes(id),
      canLose: LOSABLE.includes(id),
      keystone: id === shown,
      note: id === shown ? keyNote : null,
      warn: id === shown && warn,
      wait: id === shown && keyWait && keyWait !== A_WAIT ? W.backAfter(keyWait) : null
    }));

    const count = (st) => accounts.filter((a) => a.status === st).length;
    const gone = count('gone');
    const later = count('later');
    let headline;
    let sub;
    if (!lost.length) {
      headline = W.nothingLost;
      sub = W.nothingLostSub;
    } else if (gone) {
      headline = W.lockedOut(gone);
      sub = later ? W.moreWait(later) : '';
    } else if (later) {
      headline = W.haveToWait(later);
      sub = count('now') ? W.restNow : '';
    } else {
      // at worst everything still opens, so no answer can make it better: no "at worst"
      headline = W.everything;
      sub = '';
    }
    const worded = (h) => (atWorst && lost.length && (gone || later) ? W.atWorst(h) : h);
    headline = worded(headline);
    // the headline at one account gone, two, ... up to this one: the page counts up as the crosses land
    const counting = lost.length && gone ? Array.from({ length: gone }, (_, k) => worded(W.lockedOut(k + 1))) : [];

    const view = { headline, sub, counting, things, accounts, ifs, more, partial: ifs === null, services, answers, have };
    return { view, scene, lang };
  }

  /**
   * The "if" rows for the worst answers `w`: each other answer to a question left open, and each thing suggest
   * offers, with the accounts it makes better; then what the person pressed, which stays so it can be taken back.
   */
  function ifsFor({ services, lost, answers, have, lang, rows: most }, start, w) {
    const now = shown(w.accounts);
    const rows = [];
    const row = (kind, id, text, pressed, list) => rows.push({ id, kind, text, pressed, rescues: list });

    for (const q of questionsFor(services)) {
      const given = answers[q.id];
      if (given === undefined) continue;
      // pressed: what it saves against the worst of the other answers
      let worstOther = null;
      for (const o of q.options) {
        if (o.id === given) continue;
        const st = shown(w.assess({ ...w.answers, [q.id]: o.id }));
        if (!worstOther || worseThan(st, worstOther) > 0) worstOther = st;
      }
      const o = q.options.find((x) => x.id === given);
      row('answer', `answer:${q.id}:${given}`, pick(lang, o.if, o.if_ja), true, worstOther ? rescued(worstOther, now) : []);
    }
    // What a row really saves: the worst case once it is true. With one thing changed and the other answers
    // left as they are it would promise more, and pressing it would then give less (the other open answers
    // are looked for again at their worst).
    // Only the accounts in `could` (saved with the other answers left as they are) can be saved at all, and
    // an account opens or not by what lies behind it alone: the ways into it, what those need, and so on.
    // So the search moves only the questions that decide such a way or give such a thing.
    const questions = questionsFor(services);
    const decides = new Map(questions.flatMap((q) => q.options.flatMap((o) => o.on.map((id) => [id, q.id]))));
    const into = new Map();
    for (const way of ways) into.set(way.of, [...(into.get(way.of) ?? []), way]);
    const behind = (ids) => {
      const seen = new Set(ids);
      const only = new Set();
      for (const id of seen) {
        for (const way of into.get(id) ?? []) {
          if (decides.has(way.id)) only.add(decides.get(way.id));
          for (const n of way.needs) seen.add(n); // a Set takes what is added while it is walked
        }
      }
      for (const q of questions) if (q.options.some((o) => (o.have ?? []).some((id) => seen.has(id)))) only.add(q.id);
      return only;
    };
    const saves = (answers2, start2, could) => {
      const ids = new Set(could.map((a) => a.id));
      const after = worstQuick(run, { services, held: start2.held, answers: answers2, extra: start2.extra, from: w.answers, only: behind(ids) });
      return rescued(now, shown(after.accounts)).filter((a) => ids.has(a.id));
    };
    // The rows not pressed, the ones that could save most first (with the other answers left as they are).
    // What a row really saves is the costly part, so it is worked out in that order and only for as many
    // rows as are asked for; `more` says that some were left.
    const was = new Map(now.map((x) => [x.id, x.status]));
    const goneToNow = (list) => list.filter((x) => x.status === 'now' && was.get(x.id) === 'gone').length;
    const cands = [];
    for (const { q, o, list } of answerRows(services, answers, w)) {
      if (!list.length) continue;
      cands.push({ kind: 'answer', id: `answer:${q.id}:${o.id}`, text: pick(lang, o.if, o.if_ja), could: list, real: () => saves({ ...answers, [q.id]: o.id }, start, list) });
    }
    const suggested = suggest(run, sceneOf(services, start, w.answers));
    // a way a question decides has the question's rows instead
    const offered = new Set(cleanHave(services, suggested.map((c) => c.id)));
    for (const c of suggested) {
      if (!offered.has(c.id) || have.includes(c.id)) continue;
      const after = now.map((x) => ({ id: x.id, status: c.opens.now.includes(x.id) ? 'now' : c.opens.later.includes(x.id) ? 'later' : 'gone' }));
      const could = rescued(now, after);
      if (!could.length) continue;
      cands.push({ kind: 'have', id: 'have:' + c.id, text: haveText(candidateFor(c.id), lang), could, real: () => saves(answers, startOf({ lost, have: [...have, c.id] }), could) });
    }
    cands.sort((x, y) =>
      goneToNow(y.could) - goneToNow(x.could) ||
      y.could.length - x.could.length ||
      Number(x.kind !== 'answer') - Number(y.kind !== 'answer') ||
      (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    // The first rows should speak of different accounts. A row about one service (its own question, its own
    // codes) is put off, without being worked out, once a row above already saves that account; so is a row
    // that turns out to save only accounts already saved. They come after the others.
    const own = (id) => (id.includes('.') && services.includes(id.split('.')[0]) ? id.split('.')[0] : null);
    const enough = () => most !== null && added >= most;
    let left = cands.length;
    let added = 0;
    const covered = new Set();
    const again = []; // worked out, and nothing new
    const later = []; // put off without being worked out
    const alone = []; // saves nothing by itself
    const add = (c, list) => {
      for (const x of list) covered.add(x.id);
      row(c.kind, c.id, c.text, false, list);
      added += 1;
    };
    for (const c of cands) {
      if (enough()) break;
      if (covered.has(own(c.id.split(':')[1]))) {
        later.push(c);
        continue;
      }
      left -= 1;
      const list = c.real();
      if (!list.length) alone.push(c);
      else if (list.every((x) => covered.has(x.id))) again.push([c, list]);
      else add(c, list);
    }
    for (const [c, list] of again) {
      if (enough()) left += 1;
      else add(c, list);
    }
    for (const c of later) {
      if (enough()) break;
      left -= 1;
      const list = c.real();
      if (list.length) add(c, list);
      else alone.push(c);
    }
    // A row that saves nothing by itself is still one of the things some account needs (an Emergency Kit, with
    // two-factor authentication at its worst): without it that account could never be got back here. It comes
    // last, with every row asked for, and names those accounts as 'closer', not as saved.
    for (const c of alone) {
      if (most !== null) left += 1;
      else row(c.kind, c.id, c.text, false, c.could.map((x) => ({ id: x.id, status: 'closer' })));
    }
    for (const id of have) {
      // pressed: what it saves, with the same answers and without it
      const without = startOf({ lost, have: have.filter((x) => x !== id) });
      const st = statusesIn(sceneOf(services, without, w.answers), now.map((x) => x.id));
      row('have', 'have:' + id, haveText(candidateFor(id), lang), true, rescued(st, now));
    }

    const order = new Map(services.map((id, k) => [id, k]));
    return {
      // what was pressed first; the rest stay in the order they were worked out
      rows: rows
        .map((r) => ({
          ...r,
          rescues: r.rescues
            .sort((x, y) => (order.get(x.id) ?? Infinity) - (order.get(y.id) ?? Infinity))
            .map((x) => ({ id: x.id, name: shortName(x.id, lang), status: x.status }))
        }))
        .sort((x, y) => Number(y.pressed) - Number(x.pressed)),
      more: left > 0,
      // an answer not given could still change the result
      open: cands.some((c) => c.kind === 'answer')
    };
  }

  /** Each account's status in a scene (now, later or gone). */
  function statusesIn(scene, ids) {
    const fast = cascade(run, { ...scene, allowSlow: false }).open;
    const slow = cascade(run, { ...scene, held: [...fast.keys()], allowSlow: true }).open;
    return ids.map((id) => ({ id, status: fast.has(id) ? 'now' : slow.has(id) ? 'later' : 'gone' }));
  }

  /** The condition of a "have" row, after "If " or 「もし」. */
  function haveText(c, lang) {
    const W = WORDS[lang];
    if (c.type === 'way') {
      const way = waysById.get(c.id);
      const label = pick(lang, way.label, way.label_ja);
      const service = shortName(way.of, lang);
      return W.haveWay(label, label.includes(service) ? null : service);
    }
    if (c.id === 'seckey') return W.haveSeckey;
    if (c.id === 'notebook') return W.haveNotebook;
    if (c.id === '1password.kit') return W.haveKit;
    const m = /^([^.]+)\.(codes|code)$/.exec(c.id);
    if (m) return W.haveCodes(shortName(m[1], lang));
    const item = items.get(c.id) ?? { id: c.id };
    return (item.kind === 'person' ? W.havePerson : W.havePrepared)(itemName(item, lang));
  }

  /**
   * For each account not open right away: the thing on the page that took it down (a lost thing or another
   * account, null when neither) and how many such steps it is from a lost thing (see falls). `roots`: for an
   * account taken down by a lost thing when two are lost, each one that would by itself bring it back, so the
   * page can draw from the one just pressed.
   */
  function pulledBy(scene, lost, openNow, accounts) {
    const at = falls(ways, { open: openNow, lost, extra: scene.extra, off: scene.off });
    // what opens right away with one of the lost things back: asked only when more than one is lost
    const back = lost.length > 1
      ? lost.map((id) => [id, cascade(run, { held: [...scene.held, id], extra: scene.extra, off: scene.off, allowSlow: false }).open])
      : [];
    const onPage = new Set([...lost, ...accounts.map((a) => a.id)]);
    const out = new Map();
    const find = (id) => {
      if (out.has(id)) return out.get(id);
      // up through what is not drawn (a phone number, an inbox) to the first thing that is
      let by = at.get(id)?.by ?? null;
      for (let n = 0; by && !onPage.has(by) && n < at.size; n += 1) by = at.get(by)?.by ?? null;
      if (by && !at.get(by)?.rooted) by = null; // closed whatever is lost: nothing to point from
      const direct = by !== null && lost.includes(by);
      const got = {
        by,
        step: by && !direct ? find(by).step + 1 : 1,
        roots: direct ? back.filter(([, open]) => open.has(id)).map(([thing]) => thing) : []
      };
      out.set(id, got);
      return got;
    };
    for (const a of accounts) if (a.status !== 'now') find(a.id);
    return out;
  }

  /**
   * For an account that opens only after a wait: the wait of the slow way it opens through,
   * its own or that of something it needs ("a visit to a carrier shop"), in `lang`, or A_WAIT.
   */
  function laterWaits(scene, lang, openNow = null) {
    let fast = openNow;
    let slow = null;
    return (id) => {
      fast ??= cascade(run, { held: scene.held, extra: scene.extra, off: scene.off, allowSlow: false }).open;
      slow ??= cascade(run, { held: [...fast.keys()], extra: scene.extra, off: scene.off, allowSlow: true }).open;
      if (fast.has(id)) return null; // at hand or open right away: no wait to name
      return waitOfWay(slowRoute(id, scene, fast, slow)?.way ?? null, lang);
    };
  }

  // the English length decides in both languages, so both write the same waits
  const waitOfWay = (way, lang) => (way?.wait && way.wait.length <= LONGEST_WAIT ? pick(lang, way.wait, way.wait_ja) : A_WAIT);

  /**
   * The slow way an item not open right away opens through: its own, or that of something one of its ways
   * needs. `path`: the ways and items on the way there, [way, item id, way, item id, ...]. Only a slow way that
   * says its wait is taken, unless `anyWait`; null when there is none.
   * @returns {{ way: object, path: (object|string)[] } | null}
   */
  function slowRoute(id, scene, fast, slow, anyWait = false, seen = new Set()) {
    if (seen.has(id)) return null;
    seen.add(id);
    const inUse = (w) => (w.on || scene.extra.includes(w.id)) && !scene.off.includes(w.id);
    const usable = ways.filter((w) => w.of === id && inUse(w) && w.needs.every((n) => slow.has(n)));
    for (const w of usable) if (w.slow && (w.wait || anyWait)) return { way: w, path: [] };
    for (const w of usable) {
      for (const n of w.needs) {
        const found = fast.has(n) ? null : slowRoute(n, scene, fast, slow, anyWait, seen);
        if (found) return { way: found.way, path: [w, n, ...found.path] };
      }
    }
    return null;
  }

  /**
   * What the page says under a pressed tile.
   * - `text`, `source`: the one line: a way in (the first that works, else the first stopped one) and what it
   *   misses, with the official page it comes from.
   * - `said`, `rows`, `query`: for an account not open right away, the paths through the graph that stop it,
   *   from the why query; null for an open account (and for one with no way in that the query can follow).
   *   `said`: the sentence over the rows.
   *   `rows`: one per usable fast way into the account, in rank order, `{ way, state: 'blocked', wait: null, chain }`,
   *   the shortest path that stops it; for an account that opens after a wait, one more,
   *   `{ way, state: 'later', wait, chain }`, ending at the slow way it opens through. `wait`: what to wait for
   *   ("a visit to a carrier shop"), or null when it is too long to write.
   *   `chain`: what is needed, left to right from the way into the account:
   *   `{ id, name, kind: 'way'|'item', account, art, end }`, `account` true for an account (drawn with its logo),
   *   `art` the drawing of a thing on the page (a key of ART in web/art.js), else null,
   *   `end` on the item a stopped chain ends at, else null: 'lost', 'missing' (a thing the person does not
   *   have) or 'closed' (it has ways in, none of them set up).
   *   `query`: `{ statement, parameters }`, the Cypher statement (Q.why, verbatim) and what it was run with.
   */
  function reasonFor(id, scene, lang) {
    const list = waysOf(run, id, { held: scene.held, extra: scene.extra, off: scene.off });
    const way = list.find((w) => w.state === 'now')
      ?? list.find((w) => w.state === 'later')
      ?? list.find((w) => w.basis !== 'session')
      ?? list[0];
    const line = way
      ? {
        text: WORDS[lang].reason(pick(lang, way.label, way.label_ja), way.state === 'blocked' ? way.missing.map((m) => pick(lang, m.name, m.name_ja)) : []),
        source: way.basis === 'official' ? way.source : null
      }
      : { text: '', source: null };
    const none = { ...line, said: null, rows: null, query: null };
    const fast = cascade(run, { held: scene.held, extra: scene.extra, off: scene.off, allowSlow: false }).open;
    if (fast.has(id)) return none;
    const slow = cascade(run, { held: [...fast.keys()], extra: scene.extra, off: scene.off, allowSlow: true }).open;

    // the usable fast ways into it, and the shortest stopping path of each: the query gives the shortest paths
    // first, so it is asked for more until every way has one (or there are no more)
    const inUse = (w) => (w.on || scene.extra.includes(w.id)) && !scene.off.includes(w.id);
    const into = ways.filter((w) => w.of === id && inUse(w) && !w.slow);
    const parameters = { id, open: [...fast.keys()], extra: [...scene.extra], off: [...scene.off], fresh: false, allowSlow: false, limit: WHY_FIRST };
    let first;
    for (;;) {
      const chains = run(Q.why, parameters).rows.map((r) => r.chain);
      first = new Map();
      for (const chain of chains) if (chain.length > 1 && !first.has(chain[1].id)) first.set(chain[1].id, chain);
      if (into.every((w) => first.has(w.id)) || chains.length < parameters.limit || parameters.limit >= WHY_MOST) break;
      parameters.limit *= 2;
    }

    const lost = (n) => LOSABLE.includes(n) && !scene.held.includes(n);
    const hasWays = (n) => ways.some((w) => w.of === n);
    const token = (n, end) => {
      if (waysById.has(n)) {
        const w = waysById.get(n);
        return { id: n, name: pick(lang, w.label, w.label_ja), kind: 'way', account: false, art: null, end: null };
      }
      const item = items.get(n) ?? { id: n };
      const account = item.kind === 'account';
      return { id: n, name: account ? shortName(n, lang) : itemLabel(item, lang), kind: 'item', account, art: ART[n] ?? null, end: end ? (lost(n) ? 'lost' : hasWays(n) ? 'closed' : 'missing') : null };
    };
    const rows = into.filter((w) => first.has(w.id)).map((w) => {
      const steps = first.get(w.id).slice(1);
      return { way: w.id, state: 'blocked', wait: null, chain: steps.map((s, k) => token(s.id, k === steps.length - 1)) };
    });
    const later = slow.has(id);
    if (later) {
      // the one the tile's wait comes from, else any slow way it opens through
      const route = slowRoute(id, scene, fast, slow) ?? slowRoute(id, scene, fast, slow, true);
      if (route) {
        const wait = waitOfWay(route.way, lang);
        const ids = [...route.path.map((x) => (typeof x === 'string' ? x : x.id)), route.way.id];
        rows.push({ way: ids[0], state: 'later', wait: wait === A_WAIT ? null : wait, chain: ids.map((n) => token(n, false)) });
      }
    }
    if (!rows.length) return none;
    const W = WORDS[lang];
    const name = shortName(id, lang);
    return {
      ...line,
      said: later ? W.opensAfterWait(name) : W.waysStopped(name, rows.length),
      rows,
      query: { statement: Q.why, parameters }
    };
  }

  /**
   * The graph with these answers and what the person has written in, for an AI agent to read.
   * @param {{ services: string[], answers: Record<string,string>, have?: string[] }} input
   */
  function exportFor(input) {
    const services = cleanServices(input.services);
    sync(services);
    const have = cleanHave(services, input.have).map((id) => {
      const c = candidateFor(id);
      return { add: c.add, ways: c.ways, said: haveText(c, 'en') };
    });
    return exportDump(run, { services, answers: cleanAnswers(services, input.answers), have });
  }

  return { result, quick, exportDump: exportFor };
}
