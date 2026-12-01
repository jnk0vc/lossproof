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
export function explore(run, { services, held, answers = {}, skipped = [], cap = 200, extra = [], off = [] }) {
  let queries = 0;
  /** @type {Run} */
  const counted = (q, p) => {
    queries += 1;
    return run(q, p);
  };
  const questions = questionsFor(services);
  const skip = new Set(skipped);
  /** @type {Record<string, string>} */
  const fixed = {};
  for (const q of questions) if (answers[q.id] !== undefined && !skip.has(q.id)) fixed[q.id] = answers[q.id];
  const open = questions.filter((q) => fixed[q.id] === undefined);

  const items = listItems(counted);
  const accounts = items.filter((i) => i.kind === "account").map((i) => i.id);
  const callerExtra = new Set(extra);
  const callerOff = new Set(off);

  /** @type {Map<string, { choice: Record<string, string>, status: Status[] }>} */
  const seen = new Map();
  const keyOf = (/** @type {Record<string, string>} */ choice) => open.map((q) => choice[q.id] ?? q.default).join("|");
  /** @param {Record<string, string>} choice answers for open questions; the rest use defaults */
  const assessChoice = (choice) => {
    const key = keyOf(choice);
    const hit = seen.get(key);
    if (hit) return hit.status;
    const full = Object.fromEntries(open.map((q) => [q.id, choice[q.id] ?? q.default]));
    const sc = scenario({ questions, answers: { ...fixed, ...full } });
    const scene = {
      extra: [...new Set([...sc.extra, ...extra])],
      off: [...new Set([...sc.off.filter((w) => !callerExtra.has(w)), ...callerOff])],
    };
    // Wave by wave: on the WASM engine this is about ten times faster than the one-statement cascade.
    // The cascade only ever adds, so the slow one starts from what the fast one opened.
    const fast = cascade(counted, { ...scene, held: [...held, ...sc.have], allowSlow: false }).open;
    const slow = cascade(counted, { ...scene, held: [...fast.keys()], allowSlow: true }).open;
    /** @type {Status[]} */
    const status = accounts.map((a) => (fast.has(a) ? "now" : slow.has(a) ? "later" : "never"));
    seen.set(key, { choice: full, status });
    return status;
  };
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
  const results = [...seen.values()];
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
    queries,
  };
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
