// What the screens show, built from the Lossproof core (no DOM here).
// Give it a `run` from src/engine/wasm-memory.js (web/worker.js) or src/engine/wasm-node.js (checks under Node).
import { SERVICES, getService } from '../src/catalog/index.js';
import { init, defaultHeld, listItems, listWays } from '../src/core/store.js';
import { syncCatalog } from '../src/core/setup.js';
import { questionsFor, scenario, explore, waysOf, keystone } from '../src/core/whatif.js';
import { suggest, cascade } from '../src/core/cascade.js';
import { exportDump } from '../src/core/portable.js';

export const DEFAULT_SERVICES = ['google', 'apple', 'microsoft', 'github', '1password', 'slack', 'bank'];
export const LOSABLE = ['phone', 'computer'];
export const MAX_PANES = 4;
export const PANE_SHOWS = 6; // a pane with 7 or more names shows 6 and an "and N more" button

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

export const LOOK = {
  now: { word: 'open now', sc: '#006e8a', dot: '#006e8a', fg: '#0e1b3d', td: 'none' },
  later: { word: 'after a wait', sc: '#9a5200', dot: 'linear-gradient(90deg, #9a5200 50%, rgba(255, 255, 255, 0) 50%)', fg: '#0e1b3d', td: 'none' },
  gone: { word: 'no way in', sc: '#5b6680', dot: 'rgba(255, 255, 255, 0)', fg: '#3d4b6e', td: 'line-through' },
  depends: { word: 'it depends', sc: '#3d4b6e', dot: 'radial-gradient(circle, #3d4b6e 0 2px, rgba(255, 255, 255, 0) 2.5px)', fg: '#0e1b3d', td: 'none' }
};

const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];
const Word = (n) => (n < NUM.length ? NUM[n] : String(n));
const word = (n) => (n < NUM.length ? NUM[n].toLowerCase() : String(n));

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

/**
 * The model over one database. Results are remembered per input.
 * @param {(query: string, params?: object) => { rows: any[] }} run
 */
export function createModel(run) {
  init(run);
  let synced = '';
  const cache = new Map();
  let wayLabels = new Map(); // way id -> label, refreshed after each sync

  function sync(services) {
    const key = services.join(',');
    if (key === synced) return;
    syncCatalog(run, { services });
    synced = key;
    cache.clear();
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

  /**
   * Everything the result screen shows.
   * @param {{ services: string[], lost: string[], answers: Record<string,string>, skipped: string[], trying: object|null, picked: string|null }} input
   */
  function result(input) {
    const services = cleanServices(input.services);
    sync(services);
    const answers = cleanAnswers(services, input.answers);
    const skipped = cleanSkipped(services, input.skipped);
    const lost = (input.lost || []).filter((x) => LOSABLE.includes(x));
    const trying = input.trying || null;
    const key = JSON.stringify([services, lost, answers, skipped, trying && trying.id]);
    const core = cache.get(key) ?? coreResult({ services, lost, answers, skipped, trying });
    cache.set(key, core);
    // the reason line is worked out on its own, so pressing a name does not redo the rest
    const picked = input.picked && core.status[input.picked] ? input.picked : null;
    if (!picked) return { ...core, reason: null };
    const rkey = key + '|' + picked;
    if (!cache.has(rkey)) cache.set(rkey, reasonFor(picked, core.scene, core.status[picked]));
    return { ...core, reason: cache.get(rkey) };
  }

  function coreResult({ services, lost, answers, skipped, trying }) {
    const scene = sceneOf({ services, lost, answers, trying });

    const t0 = Date.now();
    // ways being tried win over the answers that turn them off
    const ex = explore(run, { services, held: scene.base, answers, skipped, extra: scene.tryWays });
    const exploreMs = Date.now() - t0;

    const STATUS = { now: 'now', later: 'later', never: 'gone', depends: 'depends' };
    const status = {};
    for (const a of ex.accounts) status[a.id] = STATUS[a.status];
    const ids = ex.accounts.map((a) => a.id);
    const count = (st) => ids.filter((id) => status[id] === st).length;
    const now = count('now');
    const later = count('later');
    const gone = count('gone');
    const depends = count('depends') > 0;
    const lo = ex.never.min;
    const hi = ex.never.max;

    // the one thing most accounts hang on in this scene (unanswered questions at their defaults)
    const kitems = new Map(listItems(run).map((i) => [i.id, i]));
    const first = keystone(run, { held: scene.held, extra: scene.extra, off: scene.off })[0] ?? null;
    let ks = null;
    if (first) {
      const it = kitems.get(first.id) ?? { id: first.id, kind: first.kind };
      const held = scene.held.includes(first.id);
      const fast = held ? null : cascade(run, { held: scene.held, extra: scene.extra, off: scene.off, allowSlow: false }).open;
      ks = {
        id: first.id,
        name: itemName(it),
        label: itemLabel(it),
        status: held ? 'held' : fast.has(first.id) ? 'now' : 'later',
        accounts: first.accounts
      };
    }

    let headline;
    if (ks) {
      const n = ks.accounts.length;
      headline = n === ids.length && n >= 2
        ? 'All ' + word(n) + ' accounts hang on your ' + ks.name + '.'
        : Word(n) + (n === 1 ? ' account hangs' : ' accounts hang') + ' on your ' + ks.name + '.';
    } else if (lo !== hi) {
      headline = lo === 0
        ? 'Up to ' + word(hi) + (hi === 1 ? ' account drifts' : ' accounts drift') + ' out of reach.'
        : Word(lo) + ' to ' + word(hi) + ' accounts drift out of reach.';
    } else {
      headline = lo ? Word(lo) + (lo === 1 ? ' account drifts' : ' accounts drift') + ' out of reach.'
        : later ? Word(later) + (later === 1 ? ' account has' : ' accounts have') + ' to wait.'
        : 'Everything is within reach.';
    }
    // With a keystone the headline is worked out for the default answers, so the line under it says so.
    const counts = depends && ks
      ? 'This assumes the most common setup.' + (ex.next && !trying ? ' Answer below to check yours.' : '')
      : depends
      ? now + ' open now. The rest depends on how you sign in.'
      : now + ' open now, ' + later + ' after a wait, ' + gone + ' with no way in.';

    // panes, front to back: the keystone, the accounts that hang on it, the rest, and those with no way in at all
    const byName = (a, b) => shortName(a).localeCompare(shortName(b));
    const hang = ks ? ids.filter((id) => ks.accounts.includes(id)) : [];
    const rest = ids.filter((id) => !hang.includes(id));
    const accountPane = (kind, members, always) => {
      const sorted = [...members].sort(byName);
      // whole pane closed: in every assessed answer combination / in at least one
      const closed = ex.outcomes.map((o) => sorted.every((id) => o[id] === 'never'));
      return {
        kind,
        ids: sorted,
        names: sorted.map((id) => ({ id, name: shortName(id), status: status[id] })),
        fade: always || closed.every(Boolean) ? 1 : closed.some(Boolean) ? 0.5 : 0
      };
    };
    const panes = [];
    if (ks) {
      panes.push({ kind: 'keystone', ids: [ks.id], names: [{ id: ks.id, name: ks.label, status: ks.status }], fade: 0 });
      if (hang.length) panes.push(accountPane('hang', hang, false));
    }
    const reachable = rest.filter((id) => status[id] !== 'gone');
    const unreachable = rest.filter((id) => status[id] === 'gone');
    if (reachable.length) panes.push(accountPane('rest', reachable, false));
    if (unreachable.length) panes.push(accountPane('never', unreachable, true));

    // the next step: a question, or one thing to add
    let question = null;
    if (ex.next) {
      const q = scene.questions.find((x) => x.id === ex.next);
      const n = ex.impact[ex.next];
      question = {
        id: q.id,
        text: q.text,
        options: q.options.map((o) => [o.id, o.label]),
        note: n === 1 ? 'Changes 1 account.' : 'Changes up to ' + n + ' accounts.'
      };
    }
    let add = null;
    if (!question || trying) {
      if (trying) {
        add = { candidate: trying, label: 'Take it away', note: 'You are trying it.', trying: true };
      }
      // first choice: a way in that does not go through the keystone
      if (!add && ks) add = bypass(scene, ks);
      if (!add) {
        const plain = sceneOf({ services, lost, answers, trying: null });
        const list = suggest(run, { held: plain.held, extra: plain.extra, off: plain.off });
        const top = list[0];
        if (top) {
          const c = candidateOf(top);
          const moreNow = top.now.after - top.now.before;
          const moreLater = top.later.after - top.later.before;
          const note = moreNow > 0
            ? (moreNow === 1 ? '1 more opens right away' : moreNow + ' more open right away')
            : (moreLater === 1 ? '1 more opens after a wait' : moreLater + ' more open after a wait');
          add = { candidate: c, label: candidateLabel(c), note, trying: false };
        } else {
          add = { candidate: null, label: '', note: 'Nothing you could add would change this scene.', trying: false };
        }
      }
      if (trying) question = null; // while trying something, the button to take it away stays
    }

    return {
      services, answers, skipped, scene,
      status, headline, counts, keystone: ks, panes, question, add,
      timing: { exploreMs, combinations: ex.combinations, queries: ex.queries },
      leftOut: ex.leftOut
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
  function bypass(scene, ks) {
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
    const note = most === n
      ? (n === 1 ? 'Opens it without your ' + ks.name + '.' : 'Opens all ' + word(n) + ' without your ' + ks.name + '.')
      : 'Opens ' + word(most) + ' of the ' + word(n) + ' without your ' + ks.name + '.';
    const c = candidateOf(best);
    return { candidate: c, label: candidateLabel(c), note, trying: false };
  }

  function reasonFor(id, scene, st) {
    const ways = waysOf(run, id, { held: scene.held, extra: scene.extra, off: scene.off });
    const way = ways.find((w) => w.state === 'now')
      ?? ways.find((w) => w.state === 'later')
      ?? ways.find((w) => w.basis !== 'session')
      ?? ways[0];
    if (!way) return { text: st === 'depends' ? 'It depends on how you sign in.' : '', source: null };
    let text = way.label;
    if (way.state === 'blocked' && way.missing.length) text += '. Missing: ' + way.missing.map((m) => m.name).join(', ') + '.';
    else if (!/[.?!]$/.test(text)) text += '.';
    if (st === 'depends') text = 'It depends on how you sign in. ' + text;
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

  return { sync, result, questionsFor, exportDump: exportFor };
}
