// "What if": questions instead of single ways, and everything they can change.
// Answers only become query parameters ($extra, $off, held); the cascade itself runs in cascade.js.
import { SERVICES, getService, globalQuestions } from "../catalog/index.js";
import { catalogData } from "./setup.js";
import { cascade } from "./cascade.js";
import { defaultHeld, listItems, listWays } from "./store.js";

/** @typedef {import('./schema.js').Run} Run */
/** @typedef {import('../catalog/index.js').Question} Question */
/** @typedef {'now'|'later'|'never'} Status */

const STATUSES = /** @type {const} */ (["now", "later", "never"]);

/**
 * The questions to show for the chosen services: their own questions, then the inbox and passwords questions.
 * An answer is left out when one of its ways or items is not in the catalog for these services
 * (for example "With Google" when Google is not chosen). A question with one answer left is not shown.
 * @param {string[]} services
 * @returns {Question[]}
 */
export function questionsFor(services) {
  const { items, ways } = catalogData(services);
  const wayIds = new Set(ways.map((w) => w.id));
  const itemIds = new Set(items.map((i) => i.id));
  const chosen = new Set(services.map((id) => getService(id).id));
  const picked = SERVICES.filter((s) => chosen.has(s.id));
  const all = [...picked.flatMap((s) => s.questions ?? []), ...globalQuestions(picked)];
  return all
    .map((q) => ({
      ...q,
      options: q.options.filter((o) => o.on.every((w) => wayIds.has(w)) && (o.have ?? []).every((i) => itemIds.has(i))),
    }))
    .filter((q) => q.options.length > 1)
    .map((q) => {
      if (!q.options.some((o) => o.id === q.default)) throw new Error(`Question ${q.id}: default answer ${q.default} is not offered`);
      return q;
    });
}

/**
 * Turn answers into query parameters. Unanswered questions use their default answer.
 * Answers to questions not in `questions` are ignored.
 * @param {{ questions: Question[], answers?: Record<string, string> }} args
 * @returns {{ extra: string[], off: string[], have: string[] }} `have` is for the caller to add to `held`
 */
export function scenario({ questions, answers = {} }) {
  const extra = new Set();
  const off = new Set();
  const have = new Set();
  for (const q of questions) {
    const pick = answers[q.id] ?? q.default;
    const opt = q.options.find((o) => o.id === pick);
    if (!opt) throw new Error(`Question ${q.id}: unknown answer ${pick}`);
    const range = new Set(q.options.flatMap((o) => o.on));
    for (const w of opt.on) extra.add(w);
    for (const w of range) if (!opt.on.includes(w)) off.add(w);
    for (const i of opt.have ?? []) have.add(i);
  }
  const sorted = (/** @type {Set<string>} */ s) => [...s].sort();
  return { extra: sorted(extra), off: sorted(off), have: sorted(have) };
}

/**
 * @typedef {object} Assessed one answer combination and what it gives
 * @property {Record<string, string>} choice  an answer for every question
 * @property {Status[]} status                 per account, in the order of `accounts`
 * @property {number} never
 * @property {number} later
 * @property {number} spare  ways in use that work (counted with and without waits): fewer means more fragile
 * @property {number} dist   unanswered questions not at their default answer
 * @property {Map<string, unknown>} open  every item that opens, waits included
 */

/**
 * The part explore, worstQuick and worst share: the questions left open, and every answer combination
 * assessed so far, so that one search reuses what another worked out.
 * `extra` and `off` are added to every combination: the caller's extra wins over the answers' off,
 * and the caller's off wins over everything (as $off wins over $extra in the queries).
 * `questions` replaces the questions of the services (for a graph that is not the catalog's).
 * @param {Run} run
 * @param {{ services: string[], held: string[], answers?: Record<string, string>, skipped?: string[], extra?: string[], off?: string[], questions?: Question[] }} args
 */
function assessor(run, { services, held, answers = {}, skipped = [], extra = [], off = [], questions = questionsFor(services) }) {
  let queries = 0;
  /** @type {Run} */
  const counted = (q, p) => {
    queries += 1;
    return run(q, p);
  };
  const skip = new Set(skipped);
  /** @type {Record<string, string>} */
  const fixed = {};
  for (const q of questions) if (answers[q.id] !== undefined && !skip.has(q.id)) fixed[q.id] = answers[q.id];
  const open = questions.filter((q) => fixed[q.id] === undefined);

  const accounts = listItems(counted).filter((i) => i.kind === "account").map((i) => i.id);
  const ways = listWays(counted);
  const isOn = new Map(ways.map((w) => [w.id, w.on]));
  const callerExtra = new Set(extra);
  const callerOff = new Set(off);

  /** @type {Map<string, Assessed>} */
  const seen = new Map();
  /**
   * @param {Record<string, string>} choice answers that differ from the start: the given answers, then the defaults
   *   (a given answer can be replaced too, to see what it changes)
   * @returns {Assessed}
   */
  const assess = (choice) => {
    const full = Object.fromEntries(questions.map((q) => [q.id, choice[q.id] ?? fixed[q.id] ?? q.default]));
    const key = questions.map((q) => full[q.id]).join("|");
    const hit = seen.get(key);
    if (hit) return hit;
    const sc = scenario({ questions, answers: full });
    const sceneExtra = new Set([...sc.extra, ...extra]);
    const sceneOff = new Set([...sc.off.filter((w) => !callerExtra.has(w)), ...callerOff]);
    // Only what turns a way from its own `on`: the same ways count, and the queries get shorter lists.
    const scene = {
      extra: [...sceneExtra].filter((id) => isOn.get(id) === false && !sceneOff.has(id)),
      off: [...sceneOff].filter((id) => isOn.get(id) === true),
    };
    // Wave by wave: on the WASM engine this is about ten times faster than the one-statement cascade.
    // The cascade only ever adds, so the slow one starts from what the fast one opened.
    const fast = cascade(counted, { ...scene, held: [...held, ...sc.have], allowSlow: false }).open;
    const slow = cascade(counted, { ...scene, held: [...fast.keys()], allowSlow: true }).open;
    /** @type {Status[]} */
    const status = accounts.map((a) => (fast.has(a) ? "now" : slow.has(a) ? "later" : "never"));
    let spare = 0;
    for (const w of ways) {
      if (!(w.on || sceneExtra.has(w.id)) || sceneOff.has(w.id)) continue;
      if (w.needs.every((n) => slow.has(n))) spare += 1;
      if (!w.slow && w.needs.every((n) => fast.has(n))) spare += 1;
    }
    const entry = {
      choice: full,
      status,
      never: status.filter((s) => s === "never").length,
      later: status.filter((s) => s === "later").length,
      spare,
      dist: open.filter((q) => full[q.id] !== q.default).length,
      open: slow,
    };
    seen.set(key, entry);
    return entry;
  };
  /** Whether an assessed combination keeps the given answers (one assessed to see what an answer changes does not). */
  const keeps = (/** @type {Assessed} */ e) => Object.entries(fixed).every(([id, a]) => e.choice[id] === a);

  const wayById = new Map(ways.map((w) => [w.id, w]));
  /**
   * False when answering `q` with `answer` instead of its answer in `e` only takes away ways that do not work in `e`
   * (and no item held): the cascade only adds, so the result opens at least as much, through at least as many ways.
   * @param {Assessed} e @param {Question} q @param {string} answer
   */
  const canWorsen = (e, q, answer) => {
    const from = q.options.find((o) => o.id === e.choice[q.id]);
    const to = q.options.find((o) => o.id === answer);
    if (!from || !to) return true;
    if ((from.have ?? []).some((i) => !(to.have ?? []).includes(i))) return true;
    return from.on.some((id) => {
      const w = wayById.get(id);
      return !to.on.includes(id) && !callerExtra.has(id) && !callerOff.has(id) && !!w && w.needs.every((n) => e.open.has(n));
    });
  };
  /**
   * False when answering `q` with `answer` instead of its answer in `e` adds no item and turns on no way that can
   * work from what opens in `e` (or from what other ways it turns on open): nothing more can open.
   * @param {Assessed} e @param {Question} q @param {string} answer
   */
  const canImprove = (e, q, answer) => {
    const from = q.options.find((o) => o.id === e.choice[q.id]);
    const to = q.options.find((o) => o.id === answer);
    if (!from || !to) return true;
    if ((to.have ?? []).some((i) => !(from.have ?? []).includes(i))) return true;
    const added = to.on
      .filter((id) => !from.on.includes(id) && !callerExtra.has(id) && !callerOff.has(id))
      .map((id) => wayById.get(id))
      .filter((w) => w !== undefined);
    const reach = new Set(e.open.keys());
    for (let more = true; more;) {
      more = false;
      for (const w of added) {
        if (!reach.has(w.of) && w.needs.every((n) => reach.has(n))) {
          reach.add(w.of);
          more = true;
        }
      }
    }
    return added.some((w) => w.needs.every((n) => reach.has(n)));
  };
  return { questions, open, skip, accounts, seen, assess, keeps, canWorsen, canImprove, queries: () => queries };
}

/** @typedef {ReturnType<typeof assessor>} Assessor */

/** Positive when `a` is worse than `b`: more accounts never open, then more that wait. */
const worse = (/** @type {Assessed} */ a, /** @type {Assessed} */ b) => a.never - b.never || a.later - b.later;

/**
 * Which accounts the unanswered questions can still change.
 * 1. Screen: with the other questions at their defaults, try each other answer of one question at a time,
 *    and keep the questions that change the status of at least one account.
 * 2. Enumerate: take the kept questions, most accounts changed first, while the number of answer combinations
 *    stays within `cap`; the rest stay at their defaults. Every combination is assessed (now / later / never).
 * Every assessed combination (screening included) is a real way to answer, so all of them feed the results.
 * `extra` and `off` are added to every combination: the caller's extra wins over the answers' off,
 * and the caller's off wins over everything (as $off wins over $extra in the queries).
 * @param {Run} run
 * @param {{ services: string[], held: string[], answers?: Record<string, string>, skipped?: string[], cap?: number, extra?: string[], off?: string[] }} args
 */
export function explore(run, { cap = 200, ...args }) {
  return exploreWith(assessor(run, args), cap);
}

/** explore over an assessor that has assessed nothing yet. @param {Assessor} A @param {number} cap */
function exploreWith(A, cap) {
  const { open, skip, accounts, seen } = A;
  const assessChoice = (/** @type {Record<string, string>} */ choice) => A.assess(choice).status;
  const diff = (/** @type {Status[]} */ a, /** @type {Status[]} */ b) => accounts.filter((_, k) => a[k] !== b[k]);

  // 1. Screen one question at a time.
  const base = assessChoice({});
  /** @type {Map<string, number>} */
  const screened = new Map();
  for (const q of open) {
    const changed = new Set();
    for (const o of q.options) {
      if (o.id === q.default) continue;
      for (const a of diff(base, assessChoice({ [q.id]: o.id }))) changed.add(a);
    }
    screened.set(q.id, changed.size);
  }
  const effective = open
    .filter((q) => (screened.get(q.id) ?? 0) > 0)
    .sort((a, b) => (screened.get(b.id) ?? 0) - (screened.get(a.id) ?? 0));

  // 2. Enumerate the questions that fit within cap.
  const enumerated = [];
  let total = 1;
  for (const q of effective) {
    if (total * q.options.length > cap) break;
    enumerated.push(q);
    total *= q.options.length;
  }
  /** @type {Record<string, string>[]} */
  let combos = [{}];
  for (const q of enumerated) combos = combos.flatMap((c) => q.options.map((o) => ({ ...c, [q.id]: o.id })));
  for (const c of combos) assessChoice(c);

  // Results over every assessed combination.
  const results = [...seen.values()].filter(A.keeps);
  // `base`: the status with every unanswered question at its default answer.
  const perAccount = accounts.map((id, k) => {
    const set = new Set(results.map((r) => r.status[k]));
    const statuses = STATUSES.filter((s) => set.has(s));
    return { id, statuses, status: statuses.length === 1 ? statuses[0] : "depends", base: base[k] };
  });
  const range = (/** @type {Status} */ s) => {
    const n = results.map((r) => r.status.filter((x) => x === s).length);
    return { min: Math.min(...n), max: Math.max(...n) };
  };

  // Accounts a question changes: combinations that differ only in that question's answer.
  /** @type {Record<string, number>} */
  const impact = {};
  for (const q of open) {
    /** @type {Map<string, Status[][]>} */
    const groups = new Map();
    for (const r of results) {
      const key = open.filter((x) => x !== q).map((x) => r.choice[x.id]).join("|");
      groups.set(key, [...(groups.get(key) ?? []), r.status]);
    }
    const changed = new Set();
    for (const list of groups.values()) {
      for (let k = 0; k < accounts.length; k += 1) {
        if (new Set(list.map((s) => s[k])).size > 1) changed.add(accounts[k]);
      }
    }
    impact[q.id] = changed.size;
  }
  let next = null;
  for (const q of open) {
    if (skip.has(q.id) || !impact[q.id]) continue;
    if (!next || impact[q.id] > impact[next]) next = q.id;
  }

  // Distinct outcomes: account id -> status, one per different result.
  /** @type {Map<string, Record<string, Status>>} */
  const outcomes = new Map();
  for (const r of results) {
    const key = r.status.join("|");
    if (!outcomes.has(key)) outcomes.set(key, Object.fromEntries(accounts.map((id, k) => [id, r.status[k]])));
  }

  const inEnum = new Set(enumerated.map((q) => q.id));
  return {
    accounts: perAccount,
    never: range("never"),
    now: range("now"),
    impact,
    next,
    enumerated: enumerated.map((q) => q.id),
    // Questions that change something but did not fit within cap; they stayed at their defaults.
    leftOut: effective.filter((q) => !inEnum.has(q.id)).map((q) => q.id),
    combinations: results.length,
    outcomes: [...outcomes.values()],
    queries: A.queries(),
  };
}

/**
 * From `start`, look at each unanswered question in turn and switch it to the answer that makes things worst
 * when only that question changes; a tie on the accounts goes to the answer that leaves fewer ways working,
 * so two questions that only matter together are still found. One round, and a second when something got worse.
 * @param {Assessor} A @param {Record<string, string>} start @returns {Assessed}
 */
function climb(A, start, only = null) {
  let cur = A.assess(start);
  for (let round = 0; round < 2; round += 1) {
    let moved = false;
    for (const q of A.open) {
      if (only && !only.has(q.id)) continue;
      let best = cur;
      for (const o of q.options) {
        if (o.id === cur.choice[q.id] || !A.canWorsen(cur, q, o.id)) continue;
        const e = A.assess({ ...cur.choice, [q.id]: o.id });
        if ((worse(e, best) || best.spare - e.spare) > 0) best = e;
      }
      if (best !== cur) {
        // only a worse status calls for another round: fewer ways working is a step toward one
        if (worse(best, cur) > 0) moved = true;
        cur = best;
      }
    }
    if (!moved) break;
  }
  return cur;
}

/**
 * The worst combination assessed so far (that keeps the given answers), the one with fewest answers off their
 * default among equals; then each answer off its default goes back to it when that is no better.
 * @param {Assessor} A @returns {Assessed}
 */
function settle(A, only = null) {
  let cur = /** @type {Assessed | null} */ (null);
  for (const e of A.seen.values()) {
    if (A.keeps(e) && (!cur || (worse(e, cur) || cur.dist - e.dist) > 0)) cur = e;
  }
  for (const q of A.open) {
    if (!cur || cur.choice[q.id] === q.default || (only && !only.has(q.id))) continue;
    const back = A.assess({ ...cur.choice, [q.id]: q.default });
    if (worse(back, cur) >= 0) cur = back;
  }
  return /** @type {Assessed} */ (cur);
}

/** What worstQuick and worst return. @param {Assessor} A @param {Assessed} e */
function worstOf(A, e) {
  return {
    answers: e.choice,
    accounts: A.accounts.map((id, k) => ({ id, status: e.status[k] })),
    /** Each account's status with other answers (missing ones: the given answer, else the default). */
    assess: (/** @type {Record<string, string>} */ answers) => {
      const got = A.assess(answers);
      return A.accounts.map((id, k) => ({ id, status: got.status[k] }));
    },
    /** False when answering question `qid` with `answer` instead can open nothing more than these answers do. */
    mayHelp: (/** @type {string} */ qid, /** @type {string} */ answer) => {
      const q = A.questions.find((x) => x.id === qid);
      return !q || A.canImprove(e, q, answer);
    },
  };
}

/**
 * The worst way the unanswered questions could be answered, found quickly: start from the default answers
 * (or from `from`) and switch one question at a time to its worst answer (see climb). The given answers stay as they are.
 * "Worst": the most accounts that never open, then the most that wait, then the fewest answers off their default.
 * `only`: the questions the search may move, for a caller that knows the others cannot matter; the rest stay as in `from`.
 * @param {Run} run
 * @param {{ services: string[], held: string[], answers?: Record<string, string>, skipped?: string[], extra?: string[], off?: string[], questions?: Question[], from?: Record<string, string> }} args
 * @returns {{ answers: Record<string, string>, accounts: { id: string, status: Status }[], assess: (answers: Record<string, string>) => { id: string, status: Status }[], mayHelp: (qid: string, answer: string) => boolean }}
 *   `answers` has an answer for every question
 */
export function worstQuick(run, { from = {}, only = null, ...args }) {
  const A = assessor(run, args);
  const start = Object.fromEntries(A.open.filter((q) => q.options.some((o) => o.id === from[q.id])).map((q) => [q.id, from[q.id]]));
  climb(A, start, only);
  return worstOf(A, settle(A, only));
}

/**
 * The worst of every combination explore assesses and of what worstQuick finds (climbing again from explore's
 * worst when that is worse). With more combinations than `cap`, it is the worst of those assessed: `capped: true`.
 * @param {Run} run
 * @param {Parameters<typeof explore>[1] & { questions?: Question[] }} args
 * @returns {ReturnType<typeof worstQuick> & { capped: boolean }}
 */
export function worst(run, { cap = 200, ...args }) {
  const A = assessor(run, args);
  const ex = exploreWith(A, cap);
  const climbed = climb(A, {});
  const found = settle(A);
  if (worse(found, climbed) > 0) climb(A, found.choice);
  return { ...worstOf(A, settle(A)), capped: ex.leftOut.length > 0 };
}

/**
 * Each account's status with every unanswered (or skipped) question at its default answer: explore's `base`,
 * without trying the other answers (two cascades instead of one pair per combination).
 * @param {Run} run
 * @param {{ services: string[], held: string[], answers?: Record<string, string>, skipped?: string[], extra?: string[], off?: string[] }} args
 * @returns {{ id: string, status: Status }[]}
 */
export function baseStatus(run, { services, held, answers = {}, skipped = [], extra = [], off = [] }) {
  const skip = new Set(skipped);
  const all = Object.fromEntries(
    questionsFor(services).map((q) => [q.id, answers[q.id] !== undefined && !skip.has(q.id) ? answers[q.id] : q.default]),
  );
  // with every question answered, explore assesses that one combination and nothing else
  return explore(run, { services, held, answers: all, extra, off }).accounts.map(({ id, base }) => ({ id, status: base }));
}

/**
 * Steps from what you hold to each item, through every way that does not rely on being signed in already.
 * Every root you have is held (or `held` when given), slow ways count, and a root is 0.
 * Items that never open get the deepest step + 1.
 * @param {Run} run
 * @param {{ held?: string[], extra?: string[], off?: string[] }} scene
 * @returns {Record<string, number>}
 */
export function depths(run, { held, extra = [], off = [] } = {}) {
  const { open } = cascade(run, { held: held ?? defaultHeld(run), extra, off, fresh: true, allowSlow: true });
  const deepest = Math.max(0, ...[...open.values()].map((o) => o.wave));
  return Object.fromEntries(listItems(run).map((i) => [i.id, open.get(i.id)?.wave ?? deepest + 1]));
}

/**
 * The single things most accounts hang on in this scene.
 * For every candidate item that is open (held, or opened with slow ways allowed) and that at least one way in use needs:
 * block it (take it out of `held`, and put every way into it in `off`), run the slow cascade again,
 * and list the accounts that were open and are not any more (the candidate itself included when it is an account).
 * Unless `assumed` is true, a candidate must be asked for by a way into an account that is sourced or already
 * in place (basis "official" or "session"). So the photo ID is not named: a bank branch is only assumed to check
 * it, and the carrier checks it to hand back the phone number, which is what the accounts ask for.
 * Every way still takes part in the cascades.
 * @param {Run} run
 * @param {{ held?: string[], extra?: string[], off?: string[], assumed?: boolean }} scene `held` defaults to every root you have
 * @returns {{ id: string, kind: string, accounts: string[] }[]} most accounts first; candidates with none are left out
 */
export function keystone(run, { held, extra = [], off = [], assumed = false } = {}) {
  const items = listItems(run);
  const kinds = new Map(items.map((i) => [i.id, i.kind]));
  const accounts = items.filter((i) => i.kind === "account").map((i) => i.id);
  const ways = listWays(run);
  const inUse = ways.filter((w) => (w.on || extra.includes(w.id)) && !off.includes(w.id));
  const direct = (/** @type {import('./schema.js').Way} */ w) => w.basis !== "typical" && kinds.get(w.of) === "account";
  const needed = new Set(inUse.filter((w) => assumed || direct(w)).flatMap((w) => w.needs));
  const base = cascade(run, { held: held ?? defaultHeld(run), extra, off, allowSlow: true }).open;
  const openAccounts = accounts.filter((a) => base.has(a));

  const found = [];
  for (const [id, { wave }] of base) {
    if (!needed.has(id)) continue;
    const into = ways.filter((w) => w.of === id).map((w) => w.id);
    // Blocking an item only takes ways away, so whatever opened in an earlier wave still opens without it.
    const start = [...base].filter(([x, o]) => x !== id && (o.wave === 0 || o.wave < wave)).map(([x]) => x);
    const after = cascade(run, { held: start, extra, off: [...new Set([...off, ...into])], allowSlow: true }).open;
    const lost = openAccounts.filter((a) => !after.has(a));
    if (lost.length) found.push({ id, kind: kinds.get(id) ?? "", accounts: lost, wave });
  }
  return found
    .sort(
      (a, b) =>
        b.accounts.length - a.accounts.length ||
        Number(a.kind === "account") - Number(b.kind === "account") ||
        a.wave - b.wave ||
        a.id.localeCompare(b.id),
    )
    .map(({ id, kind, accounts: list }) => ({ id, kind, accounts: list }));
}

/**
 * The ways into one item that are in use (on or in extra, not in off), in rank order,
 * each with what it still needs and whether it works now, later, or not at all.
 * @param {Run} run
 * @param {string} id
 * @param {{ held?: string[], extra?: string[], off?: string[], fresh?: boolean }} scene
 */
export function waysOf(run, id, { held, extra = [], off = [], fresh = false } = {}) {
  const hold = held ?? defaultHeld(run);
  const fast = cascade(run, { held: hold, extra, off, fresh, allowSlow: false }).open;
  const slow = cascade(run, { held: hold, extra, off, fresh, allowSlow: true }).open;
  const names = new Map(listItems(run).map((i) => [i.id, i]));
  return listWays(run)
    .filter((w) => w.of === id && (w.on || extra.includes(w.id)) && !off.includes(w.id))
    .filter((w) => !(fresh && w.basis === "session"))
    .map((w) => {
      const missing = w.needs.filter((n) => !fast.has(n));
      const state = !w.slow && !missing.length ? "now" : w.needs.every((n) => slow.has(n)) ? "later" : "blocked";
      return {
        id: w.id,
        label: w.label,
        label_ja: w.label_ja,
        basis: w.basis ?? null,
        source: w.source ?? null,
        source_heading: w.source_heading ?? null,
        slow: w.slow,
        wait: w.wait ?? null,
        missing: missing.map((n) => ({ id: n, name: names.get(n)?.name ?? n, name_ja: names.get(n)?.name_ja ?? n })),
        state,
      };
    });
}
