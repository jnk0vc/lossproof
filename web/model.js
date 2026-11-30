// What the screens show, built from the Lossproof core (no DOM here).
// Give it a `run` from src/engine/wasm-browser.js (page) or src/engine/wasm-node.js (checks under Node).
import { SERVICES, getService } from '../src/catalog/index.js';
import { init, defaultHeld, listItems, listWays } from '../src/core/store.js';
import { syncCatalog } from '../src/core/setup.js';
import { questionsFor, scenario, explore, depths, waysOf } from '../src/core/whatif.js';
import { suggest } from '../src/core/cascade.js';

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
  let wayInfo = null; // id -> { basis, source }, refreshed after each sync

  function sync(services) {
    const key = services.join(',');
    if (key === synced) return;
    syncCatalog(run, { services });
    synced = key;
    cache.clear();
    wayInfo = new Map(listWays(run).map((w) => [w.id, { basis: w.basis ?? null, source: w.source ?? null, label: w.label }]));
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

    // explore takes no extra/off of its own, so ways being tried are slipped into every query that has them
    const runTry = scene.tryWays.length
      ? (q, p) => (p && Array.isArray(p.extra) && Array.isArray(p.off)
        ? run(q, { ...p, extra: [...new Set([...p.extra, ...scene.tryWays])], off: p.off.filter((w) => !scene.tryWays.includes(w)) })
        : run(q, p))
      : run;
    const t0 = Date.now();
    const ex = explore(runTry, { services, held: scene.base, answers, skipped });
    const exploreMs = Date.now() - t0;

    const STATUS = { now: 'now', later: 'later', never: 'gone', depends: 'depends' };
    const status = {};
    const statuses = {};
    for (const a of ex.accounts) {
      status[a.id] = STATUS[a.status];
      statuses[a.id] = a.statuses;
    }
    const ids = ex.accounts.map((a) => a.id);
    const count = (st) => ids.filter((id) => status[id] === st).length;
    const now = count('now');
    const later = count('later');
    const gone = count('gone');
    const depends = count('depends') > 0;
    const lo = ex.never.min;
    const hi = ex.never.max;

    let headline;
    if (lo !== hi) {
      headline = lo === 0
        ? 'Up to ' + word(hi) + (hi === 1 ? ' account drifts' : ' accounts drift') + ' out of reach.'
        : Word(lo) + ' to ' + word(hi) + ' accounts drift out of reach.';
    } else {
      headline = lo ? Word(lo) + (lo === 1 ? ' account drifts' : ' accounts drift') + ' out of reach.'
        : later ? Word(later) + (later === 1 ? ' account has' : ' accounts have') + ' to wait.'
        : 'Everything is within reach.';
    }
    const counts = depends
      ? now + ' open now. The rest depends on how you sign in.'
      : now + ' open now, ' + later + ' after a wait, ' + gone + ' with no way in.';

    // panes by steps from what you hold: smallest first, at most 4 (deeper ones share the last pane)
    // Depth is structural: steps from what you hold when everything is with you, not in the current scene.
    const d = depths(run, { extra: scene.extra, off: scene.off });
    const steps = [...new Set(ids.map((id) => d[id]))].sort((a, b) => a - b);
    const groups = [];
    for (const s of steps) {
      if (groups.length < MAX_PANES) groups.push([s]);
      else groups[MAX_PANES - 1].push(s);
    }
    const panes = groups.map((g) => {
      const members = ids
        .filter((id) => g.includes(d[id]))
        .sort((a, b) => d[a] - d[b] || shortName(a).localeCompare(shortName(b)));
      // whole pane closed: in every assessed answer combination / in some (per account; see the report)
      const always = members.every((id) => statuses[id].length === 1 && statuses[id][0] === 'never');
      const sometimes = members.every((id) => statuses[id].includes('never'));
      return {
        ids: members,
        names: members.map((id) => ({ id, name: shortName(id), status: status[id] })),
        fade: always ? 1 : sometimes ? 0.5 : 0
      };
    });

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
      } else {
        const plain = sceneOf({ services, lost, answers, trying: null });
        const list = suggest(run, { held: plain.held, extra: plain.extra, off: plain.off });
        const top = list[0];
        if (top) {
          const c = {
            type: top.type, id: top.id, add: top.add, ways: top.ways, text: top.text,
            wayLabel: top.type === 'way' ? wayInfo.get(top.id)?.label : undefined
          };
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
      status, headline, counts, panes, question, add,
      timing: { exploreMs, combinations: ex.combinations, queries: ex.queries },
      leftOut: ex.leftOut
    };
  }

  function reasonFor(id, scene, st) {
    const ways = waysOf(run, id, { held: scene.held, extra: scene.extra, off: scene.off });
    const way = ways.find((w) => w.basis !== 'session') ?? ways[0];
    if (!way) return { text: st === 'depends' ? 'It depends on how you sign in.' : '', source: null };
    let text = way.label;
    if (way.basis !== 'session' && way.missing.length) text += '. Missing: ' + way.missing.map((m) => m.name).join(', ') + '.';
    else if (!/[.?!]$/.test(text)) text += '.';
    if (st === 'depends') text = 'It depends on how you sign in. ' + text;
    // waysOf does not return the source yet: taken from listWays (see the report)
    const info = wayInfo.get(way.id);
    const source = way.source ?? (way.basis === 'official' ? info?.source ?? null : null);
    return { text, source: way.basis === 'official' ? source : null };
  }

  return { sync, result, questionsFor };
}
