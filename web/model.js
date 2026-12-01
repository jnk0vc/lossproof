// What the page shows, built from the Lossproof core (no DOM here).
// Give it a `run` from src/engine/wasm-memory.js (web/worker.js) or src/engine/wasm-node.js (checks under Node).
import { SERVICES, getService } from '../src/catalog/index.js';
import { init, defaultHeld, listItems, listWays } from '../src/core/store.js';
import { syncCatalog } from '../src/core/setup.js';
import { questionsFor, scenario, explore, baseStatus, waysOf, keystone } from '../src/core/whatif.js';
import { suggest, cascade } from '../src/core/cascade.js';
import { exportDump } from '../src/core/portable.js';

export const DEFAULT_SERVICES = ['google', 'apple', 'microsoft', 'github', '1password', 'slack', 'bank'];
export const LOSABLE = ['phone', 'computer'];

const SHORT = { google: 'Google', apple: 'Apple', microsoft: 'Microsoft', proton: 'Proton', aws: 'AWS', bank: 'Bank' };

/** Short display name of a service (account ids are service ids). */
export function shortName(id) {
  if (SHORT[id]) return SHORT[id];
  try {
    return getService(id).name;
  } catch {
    return id;
  }
}

/** Every service for the pick screen, in catalog order. */
export const PICKABLE = SERVICES.map((s) => ({ id: s.id, name: shortName(s.id) }));

// Counts are words up to twelve, then digits.
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const word = (n) => (n < NUM.length ? NUM[n] : String(n));
const Word = (n) => word(n).charAt(0).toUpperCase() + word(n).slice(1);

/** Keep only known service ids, in catalog order. */
export function cleanServices(ids) {
  const want = new Set(ids);
  return SERVICES.map((s) => s.id).filter((id) => want.has(id));
}

/** Keep only answers that the questions for these services offer. */
export function cleanAnswers(services, answers) {
  const qs = questionsFor(services);
  const out = {};
  for (const [id, value] of Object.entries(answers || {})) {
    const q = qs.find((x) => x.id === id);
    if (q && q.options.some((o) => o.id === value)) out[id] = value;
  }
  return out;
}

/** Keep only skipped question ids that exist for these services. */
export function cleanSkipped(services, skipped) {
  const ids = new Set(questionsFor(services).map((q) => q.id));
  return [...new Set(skipped || [])].filter((id) => ids.has(id));
}

const ITEM_NAMES = {
  phone: 'phone', computer: 'laptop at home', number: 'phone number', inbox: 'email inbox',
  passwords: 'saved passwords', authapp: 'authenticator app', seckey: 'security key',
  notebook: 'password notebook', idcard: 'photo ID', '1password.kit': '1Password Emergency Kit'
};

/**
 * How an item is called in a sentence ("your …"). Brand names keep their capitals.
 * @param {{ id: string, kind?: string, name?: string }} item
 */
export function itemName(item) {
  const { id } = item;
  if (ITEM_NAMES[id]) return ITEM_NAMES[id];
  if (item.kind === 'account') return shortName(id) + ' account';
  const m = /^([^.]+)\.(password|codes|code)$/.exec(id);
  if (m) return shortName(m[1]) + (m[2] === 'password' ? ' password' : ' backup codes');
  return (item.name ?? id).replace(/\s*\([^)]*\)/g, '').replace(/^Your /, '').trim();
}

/** The same name as it stands on its own (first letter capital). */
export function itemLabel(item) {
  const n = itemName(item);
  return n.charAt(0).toUpperCase() + n.slice(1);
}

/** Button text for a "one thing to add" candidate. */
export function candidateLabel(c) {
  if (c.type === 'way') {
    const way = c.wayLabel ?? c.text;
    return 'Turn on: ' + way;
  }
  if (c.id === 'seckey') return 'Add a security key';
  if (c.id === 'notebook') return 'Keep a password notebook';
  if (c.id === '1password.kit') return 'Keep your 1Password Emergency Kit';
  const m = /^([^.]+)\.(codes|code)$/.exec(c.id);
  if (m) return 'Keep ' + shortName(m[1]) + ' backup codes';
  return 'Prepare: ' + c.text;
}

// The drawing of each thing on the page; any other thing gets the key.
const ART = { phone: 'phone', computer: 'laptop', number: 'sim', idcard: 'id', seckey: 'seckey', inbox: 'envelope', passwords: 'key' };
const THING_LABELS = { computer: 'Laptop' };
const STATUS = { now: 'now', later: 'later', never: 'gone' };
const LONGEST_WAIT = 40; // a longer wait is written "after a wait"

/**
 * The model over one database. Results are remembered per input.
 * @param {(query: string, params?: object) => { rows: any[] }} run
 */
export function createModel(run) {
  init(run);
  let synced = '';
  const cache = new Map(); // full results and reason lines
  const quicks = new Map(); // quick results, until the full one is known
  let wayLabels = new Map(); // way id -> label, refreshed after each sync

  function sync(services) {
    const key = services.join(',');
    if (key === synced) return;
    syncCatalog(run, { services });
    synced = key;
    cache.clear();
    quicks.clear();
    wayLabels = new Map(listWays(run).map((w) => [w.id, w.label]));
  }

  /**
   * The scene for the current answers (unanswered questions at their defaults) plus what is being tried.
   * trying: { type: 'item'|'way', id, add: string[], ways: string[] } or null
   */
  function sceneOf({ services, lost, answers, trying }) {
    const questions = questionsFor(services);
    const sc = scenario({ questions, answers });
    const tryWays = trying ? trying.ways : [];
    const tryAdd = trying ? trying.add : [];
    const base = defaultHeld(run).filter((id) => !lost.includes(id));
    return {
      questions,
      base: [...new Set([...base, ...tryAdd])],             // what explore gets (it adds the answers' items itself)
      held: [...new Set([...base, ...sc.have, ...tryAdd])],
      extra: [...new Set([...sc.extra, ...tryWays])],
      off: sc.off.filter((w) => !tryWays.includes(w)),
      tryWays
    };
  }

  /** Cleaned input and the cache key of its scene. */
  function clean(input) {
    const services = cleanServices(input.services);
    sync(services);
    const answers = cleanAnswers(services, input.answers);
    const skipped = cleanSkipped(services, input.skipped);
    const lost = LOSABLE.filter((x) => (input.lost || []).includes(x)); // in one order, so pressing in another order hits the cache
    const trying = input.trying || null;
    const key = JSON.stringify([services, lost, answers, skipped, trying && trying.id]);
    return { key, args: { services, lost, answers, skipped, trying } };
  }

  /**
   * Everything the page shows.
   * @param {{ services: string[], lost: string[], answers: Record<string,string>, skipped: string[], trying: object|null, picked: string|null }} input
   */
  function result(input) {
    const { key, args } = clean(input);
    if (!cache.has(key)) cache.set(key, fullResult(key, args));
    return withReason(key, cache.get(key), input.picked);
  }

  /**
   * What result gives, from the default answers alone, so the page can draw a new scene right away:
   * `partial: true`, every account taken as sure, and no question or add yet.
   * Once result has run for this input, its full result is given instead.
   * @param {Parameters<typeof result>[0]} input
   */
  function quick(input) {
    const { key, args } = clean(input);
    if (cache.has(key)) return withReason(key, cache.get(key), input.picked);
    if (!quicks.has(key)) quicks.set(key, quickResult(args));
    return withReason(key, quicks.get(key), input.picked);
  }

  // the reason line is worked out on its own, so pressing a tile does not redo the rest
  function withReason(key, core, picked) {
    const id = picked && core.view.accounts.some((a) => a.id === picked) ? picked : null;
    if (!id) return { ...core.view, reason: null };
    const rkey = key + '|' + id;
    if (!cache.has(rkey)) cache.set(rkey, reasonFor(id, core.scene));
    return { ...core.view, reason: cache.get(rkey) };
  }

  /** The quick result, plus what trying the other answers tells: how sure each status is, the next question, one thing to add. */
  function fullResult(key, args) {
    const { services, lost, answers, skipped, trying } = args;
    const { view, scene, ks, items } = quicks.get(key) ?? quickResult(args);
    quicks.delete(key);
    const ex = explore(run, { services, held: scene.base, answers, skipped, extra: scene.tryWays });
    const unsure = new Set(ex.accounts.filter((a) => a.status === 'depends').map((a) => a.id));
    const accounts = view.accounts.map((a) => ({ ...a, sure: !unsure.has(a.id) }));
    const sub = unsure.size ? (view.sub ? view.sub + ' ' : '') + 'This assumes the most common setup.' : view.sub;

    // the next step: a question, or one thing to add
    let question = null;
    if (ex.next && !trying) {
      const q = scene.questions.find((x) => x.id === ex.next);
      question = { id: q.id, text: q.text, options: q.options.map((o) => [o.id, o.label]) };
    }
    let add = null;
    if (!question) {
      if (trying) add = { candidate: trying, label: 'Take it away', note: 'You are trying it.', trying: true };
      // first choice: a way in that does not go through the keystone
      if (!add && ks) add = bypass(scene, ks, items);
      if (!add) {
        const plain = sceneOf({ services, lost, answers, trying: null });
        const top = suggest(run, { held: plain.held, extra: plain.extra, off: plain.off })[0];
        if (top) {
          const c = candidateOf(top);
          const moreNow = top.now.after - top.now.before;
          const moreLater = top.later.after - top.later.before;
          const note = moreNow > 0
            ? (moreNow === 1 ? '1 more opens right away' : moreNow + ' more open right away')
            : (moreLater === 1 ? '1 more opens after a wait' : moreLater + ' more open after a wait');
          add = { candidate: c, label: candidateLabel(c), note, trying: false };
        } else if (accounts.some((a) => a.status !== 'now')) {
          add = { candidate: null, label: '', note: 'Nothing you could add would change this scene.', trying: false };
        }
      }
    }

    return { view: { ...view, sub, accounts, question, add, partial: false }, scene };
  }

  /** Each account at the default answers, the keystone, the notes and the headline: no explore. */
  function quickResult({ services, lost, answers, skipped, trying }) {
    const scene = sceneOf({ services, lost, answers, trying });
    // ways being tried win over the answers that turn them off
    const states = baseStatus(run, { services, held: scene.base, answers, skipped, extra: scene.tryWays });
    const items = new Map(listItems(run).map((i) => [i.id, i]));

    // the one thing most accounts hang on in this scene; shown only once something is lost
    const ks = keystone(run, { held: scene.held, extra: scene.extra, off: scene.off })[0] ?? null;
    const others = ks ? ks.accounts.filter((a) => a !== ks.id).length : 0;
    const shown = ks && lost.length && others ? ks.id : null;
    // a keystone is at hand, so the phone or the laptop as keystone is a thing you could still lose: say what that does
    const warn = LOSABLE.includes(shown);
    const keyNote = warn
      ? 'lose this too and ' + (others === 1 ? '1 account is gone' : others + ' accounts are gone')
      : others === 1 ? '1 account depends on this' : others + ' accounts depend on this';

    const waitOf = laterWaits(scene);
    // The keystone's own wait is written once, next to it. A tile repeats neither that nor the plain "a wait"
    // (the clock already says so).
    const keyWait = shown ? waitOf(shown) : null;
    const noteOf = (id) => {
      const wait = waitOf(id);
      return !wait || wait === 'a wait' || wait === keyWait ? null : 'after ' + wait;
    };
    const order = new Map(services.map((id, k) => [id, k]));
    const accounts = states
      .map((a) => ({
        id: a.id,
        name: shortName(a.id),
        status: STATUS[a.status],
        note: a.status === 'later' ? noteOf(a.id) : null,
        sure: true,
        keystone: a.id === shown ? keyNote : null
      }))
      .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));

    // the phone and the laptop, then the keystone when it is a thing, then what is being tried
    const thingIds = [...LOSABLE];
    if (shown && items.get(shown)?.kind !== 'account' && !thingIds.includes(shown)) thingIds.push(shown);
    for (const id of trying ? trying.add : []) if (!thingIds.includes(id)) thingIds.push(id);
    const things = thingIds.map((id) => ({
      id,
      name: THING_LABELS[id] ?? itemLabel(items.get(id) ?? { id }),
      art: ART[id] ?? 'key',
      lost: lost.includes(id),
      canLose: LOSABLE.includes(id),
      keystone: id === shown,
      note: id === shown ? keyNote : null,
      warn: id === shown && warn,
      wait: id === shown && keyWait && keyWait !== 'a wait' ? 'back after ' + keyWait : null
    }));

    const count = (st) => accounts.filter((a) => a.status === st).length;
    const gone = count('gone');
    const later = count('later');
    let headline;
    let sub;
    if (!lost.length) {
      headline = 'Press the things you might lose.';
      sub = 'Lossproof shows which accounts you could still get into.';
    } else if (gone) {
      headline = 'You are locked out of ' + word(gone) + (gone === 1 ? ' account.' : ' accounts.');
      sub = later === 1 ? 'One more opens only after a wait.' : later ? Word(later) + ' more open only after a wait.' : '';
    } else if (later) {
      headline = later === 1 ? 'One account has to wait.' : Word(later) + ' accounts have to wait.';
      sub = count('now') ? 'You can still get into the rest right away.' : '';
    } else {
      headline = 'You can still get into everything.';
      sub = '';
    }

    const view = { headline, sub, things, accounts, question: null, add: null, partial: true, services, answers, skipped };
    return { view, scene, ks, items };
  }

  /**
   * For an account that opens only after a wait: the wait of the slow way it opens through,
   * its own or that of something it needs ("a visit to a carrier shop"), or "a wait".
   */
  function laterWaits(scene) {
    let fast = null;
    let slow = null;
    let ways = null;
    const inUse = (w) => (w.on || scene.extra.includes(w.id)) && !scene.off.includes(w.id);
    const find = (id, seen) => {
      if (seen.has(id)) return null;
      seen.add(id);
      const usable = ways.filter((w) => w.of === id && inUse(w) && w.needs.every((n) => slow.has(n)));
      for (const w of usable) if (w.slow && w.wait) return w.wait;
      for (const w of usable) {
        for (const n of w.needs) {
          const wait = fast.has(n) ? null : find(n, seen);
          if (wait) return wait;
        }
      }
      return null;
    };
    return (id) => {
      if (!ways) {
        fast = cascade(run, { held: scene.held, extra: scene.extra, off: scene.off, allowSlow: false }).open;
        slow = cascade(run, { held: [...fast.keys()], extra: scene.extra, off: scene.off, allowSlow: true }).open;
        ways = listWays(run);
      }
      if (fast.has(id)) return null; // at hand or open right away: no wait to name
      const wait = find(id, new Set());
      return wait && wait.length <= LONGEST_WAIT ? wait : 'a wait';
    };
  }

  /** A candidate as the add button keeps it. */
  function candidateOf(c) {
    return {
      type: c.type, id: c.id, add: c.add, ways: c.ways, text: c.text,
      wayLabel: c.type === 'way' ? wayLabels.get(c.id) : undefined
    };
  }

  /**
   * The one thing to add that lets most of the keystone's accounts open without it, or null.
   * Suggestions come from the scene with the keystone blocked; those that are the keystone or a way into it are left out.
   */
  function bypass(scene, ks, items) {
    const into = listWays(run).filter((w) => w.of === ks.id).map((w) => w.id);
    const blocked = {
      held: scene.held.filter((id) => id !== ks.id),
      extra: scene.extra,
      off: [...new Set([...scene.off, ...into])]
    };
    const list = suggest(run, blocked).filter((c) => c.id !== ks.id && !c.ways.some((w) => into.includes(w)));
    let best = null;
    let most = 0;
    for (const c of list) {
      const open = cascade(run, {
        held: [...new Set([...blocked.held, ...c.add])],
        extra: [...new Set([...blocked.extra, ...c.ways])],
        off: blocked.off.filter((w) => !c.ways.includes(w)),
        allowSlow: true
      }).open;
      const m = ks.accounts.filter((a) => open.has(a)).length;
      if (m > most) {
        best = c;
        most = m;
      }
    }
    if (!best) return null;
    const n = ks.accounts.length;
    const name = itemName(items.get(ks.id) ?? { id: ks.id, kind: ks.kind });
    const note = most === n
      ? (n === 1 ? 'Opens it without your ' + name + '.' : 'Opens all ' + word(n) + ' without your ' + name + '.')
      : 'Opens ' + word(most) + ' of the ' + word(n) + ' without your ' + name + '.';
    const c = candidateOf(best);
    return { candidate: c, label: candidateLabel(c), note, trying: false };
  }

  function reasonFor(id, scene) {
    const ways = waysOf(run, id, { held: scene.held, extra: scene.extra, off: scene.off });
    const way = ways.find((w) => w.state === 'now')
      ?? ways.find((w) => w.state === 'later')
      ?? ways.find((w) => w.basis !== 'session')
      ?? ways[0];
    if (!way) return { text: '', source: null };
    let text = way.label;
    if (way.state === 'blocked' && way.missing.length) text += '. Missing: ' + way.missing.map((m) => m.name).join(', ') + '.';
    else if (!/[.?!]$/.test(text)) text += '.';
    return { text, source: way.basis === 'official' ? way.source : null };
  }

  /**
   * The graph with these answers written in, for an AI agent to read.
   * @param {{ services: string[], answers: Record<string,string>, skipped: string[] }} input
   */
  function exportFor(input) {
    const services = cleanServices(input.services);
    sync(services);
    return exportDump(run, {
      services,
      answers: cleanAnswers(services, input.answers),
      skipped: cleanSkipped(services, input.skipped)
    });
  }

  return { result, quick, exportDump: exportFor };
}
