// Cascade, reasons, rings and suggestions. Every query here is read-only.
import { Q } from "./queries.js";
import { defaultHeld, listItems, listWays, listRoots } from "./store.js";

/** @typedef {import('./schema.js').Run} Run */
/** @typedef {{ id: string, ways: string[] }} Opened */
/** @typedef {{ waves: Opened[][], open: Map<string, { wave: number, ways: string[] }> }} CascadeResult */
/** @typedef {{ id: string, text: string, text_ja: string, way: boolean }} Step */

const MAX_WAVES = 1000;

/** @param {Iterable<string> | Map<string, unknown>} open */
const idsOf = (open) => (open instanceof Map ? [...open.keys()] : [...open]);

/**
 * Run the cascade one wave per query.
 * @param {Run} run
 * @param {{ held: string[], extra?: string[], off?: string[], fresh?: boolean, allowSlow?: boolean }} scene
 * @returns {CascadeResult}
 */
export function cascade(run, { held, extra = [], off = [], fresh = false, allowSlow = false }) {
  const start = [...new Set(held)];
  /** @type {CascadeResult['open']} */
  const open = new Map(start.map((id) => [id, { wave: 0, ways: [] }]));
  const waves = [start.map((id) => ({ id, ways: [] }))];
  for (let k = 1; ; k += 1) {
    if (k > MAX_WAVES) throw new Error("Cascade did not settle");
    const rows = run(Q.wave, { open: [...open.keys()], extra, off, fresh, allowSlow }).rows;
    if (!rows.length) break;
    const wave = rows.map((r) => ({ id: r.id, ways: r.ways }));
    for (const o of wave) open.set(o.id, { wave: k, ways: o.ways });
    waves.push(wave);
  }
  return { waves, open };
}

/** The one-statement cascade and its parameters, ready for read_cypher. */
export function oneShotStatement({ held, extra = [], off = [], fresh = false, allowSlow = false, steps }) {
  return { statement: Q.cascadeOneShot, parameters: { held, extra, off, fresh, allowSlow, steps } };
}

/**
 * Whole cascade in one statement. Returns opened ids (held included).
 * @param {Run} run
 * @param {{ held: string[], extra?: string[], off?: string[], fresh?: boolean, allowSlow?: boolean, steps?: number }} scene
 * @returns {string[]}
 */
export function cascadeOneShot(run, { held, extra = [], off = [], fresh = false, allowSlow = false, steps }) {
  const n = steps ?? (run(Q.itemIds).rows[0]?.ids.length ?? 0);
  const { statement, parameters } = oneShotStatement({ held: [...new Set(held)], extra, off, fresh, allowSlow, steps: Math.max(n, 1) });
  return run(statement, parameters).rows[0]?.open ?? [];
}

/** @param {Run} run */
const itemCount = (run) => Math.max(run(Q.itemIds).rows[0]?.ids.length ?? 0, 1);

/** The one-statement why and its parameters, ready for read_cypher. */
export function whyStatement({ id, held, extra = [], off = [], fresh = false, allowSlow = false, steps, limit = 5 }) {
  return { statement: Q.whyOneShot, parameters: { id, held, extra, off, fresh, allowSlow, steps, limit } };
}

/**
 * Why an item is closed, in one statement from what is held. Same rows as why() with the cascade's open set.
 * @param {Run} run
 * @param {{ id: string, held: string[], extra?: string[], off?: string[], fresh?: boolean, allowSlow?: boolean, steps?: number, limit?: number }} args
 * @returns {Step[][]}
 */
export function whyOneShot(run, { steps, held, ...rest }) {
  const { statement, parameters } = whyStatement({ ...rest, held: [...new Set(held)], steps: steps ?? itemCount(run) });
  return run(statement, parameters).rows.map((r) => r.chain);
}

/** The one-statement recovery order and its parameters, ready for read_cypher. */
export function recoveryStatement({ held, extra = [], off = [], fresh = false, steps }) {
  return { statement: Q.recovery, parameters: { held, extra, off, fresh, steps } };
}

/**
 * What opens only with waits, in order: the step it opens at (1 = through a slow way from what opens
 * right away), the first way at that step by rank and id, and its wait.
 * @param {Run} run
 * @param {{ held: string[], extra?: string[], off?: string[], fresh?: boolean, steps?: number }} scene
 * @returns {{ id: string, name: string | null, step: number, way: string, label: string | null, wait: string | null }[]}
 */
export function recovery(run, { steps, held, ...rest }) {
  const { statement, parameters } = recoveryStatement({ ...rest, held: [...new Set(held)], steps: steps ?? itemCount(run) });
  return run(statement, parameters).rows.map((r) => ({
    id: r.id, name: r.name ?? null, step: r.step, way: r.way, label: r.label ?? null, wait: r.wait ?? null,
  }));
}

/** The one-statement "add one thing" and its parameters, ready for read_cypher. */
export function suggestStatement({ held, extra = [], off = [], fresh = false, steps }) {
  return { statement: Q.suggestOneShot, parameters: { held, extra, off, fresh, steps } };
}

/**
 * suggest() in one statement. Same candidates, counts and order; `opens` lists are sorted by id,
 * and `text` is in English only.
 * @param {Run} run
 * @param {{ held?: string[], extra?: string[], off?: string[], fresh?: boolean, steps?: number }} scene
 */
export function suggestOneShot(run, { held, steps, ...rest } = {}) {
  const h = [...new Set(held ?? defaultHeld(run))];
  const { statement, parameters } = suggestStatement({ ...rest, held: h, steps: steps ?? itemCount(run) });
  return run(statement, parameters).rows.map((r) => ({
    type: r.type,
    id: r.id,
    add: r.add,
    ways: r.ways,
    text: r.text,
    now: { before: r.now_before, after: r.now_after },
    later: { before: r.later_before, after: r.later_after },
    opens: { now: r.opens_now, later: r.opens_later },
  }));
}

/**
 * Status per item: now (no counter), later (with counter), never.
 * @param {Run} run
 * @param {{ held: string[], extra?: string[], off?: string[], fresh?: boolean }} scene
 */
export function assess(run, { held, extra = [], off = [], fresh = false }) {
  const fast = cascade(run, { held, extra, off, fresh, allowSlow: false });
  const slow = cascade(run, { held, extra, off, fresh, allowSlow: true });
  const items = listItems(run).map((it) => {
    const f = fast.open.get(it.id);
    const s = slow.open.get(it.id);
    const status = f ? "now" : s ? "later" : "never";
    const hit = f ?? s;
    return { ...it, status, wave: hit ? hit.wave : null, ways: hit ? hit.ways : [] };
  });
  const accounts = items.filter((i) => i.kind === "account");
  const count = (/** @type {string} */ s) => accounts.filter((i) => i.status === s).length;
  return {
    items,
    accounts: { total: accounts.length, now: count("now"), later: count("later"), never: count("never") },
    fast,
    slow,
  };
}

/**
 * The order things close in once `lost` is gone, read from the ways alone (no query).
 * An item closes when the last of its usable fast ways stops working, one step after the item that stopped
 * that way; a way stops with the first of its needs to close. The lost things close at step 0, and so does
 * anything closed that has no usable way (never there: `rooted` false, as is all that closes because of it).
 * Closed items that only need each other get no entry.
 * @param {import('./schema.js').Way[]} ways
 * @param {{ open: Iterable<string> | Map<string, unknown>, lost: string[], extra?: string[], off?: string[] }} scene
 *   `open`: what opens right away in this scene (cascade with allowSlow false)
 * @returns {Map<string, { step: number, by: string | null, rooted: boolean }>}
 */
export function falls(ways, { open, lost, extra = [], off = [] }) {
  const isOpen = new Set(idsOf(open));
  /** @type {Map<string, import('./schema.js').Way[]>} */
  const into = new Map();
  const ids = new Set(lost);
  for (const w of ways) {
    ids.add(w.of);
    for (const n of w.needs) ids.add(n);
    if ((w.on || extra.includes(w.id)) && !off.includes(w.id) && !w.slow) into.set(w.of, [...(into.get(w.of) ?? []), w]);
  }
  /** @type {Map<string, { step: number, by: string | null, rooted: boolean }>} */
  const at = new Map();
  for (const id of ids) {
    if (isOpen.has(id)) continue;
    if (lost.includes(id)) at.set(id, { step: 0, by: null, rooted: true });
    else if (!into.has(id)) at.set(id, { step: 0, by: null, rooted: false });
  }
  const waiting = [...ids].filter((id) => !isOpen.has(id) && !at.has(id)).sort();
  // of two needs or two ways at the same step, the one that leads back to something lost is named
  const sooner = (a, b) => a.step - b.step || Number(b.rooted) - Number(a.rooted) || a.id.localeCompare(b.id);
  for (let k = 0, last = 0; k <= last; k += 1) {
    const closing = [];
    for (const id of waiting) {
      if (at.has(id)) continue;
      let latest = null; // what stopped the way that worked longest
      for (const w of into.get(id) ?? []) {
        const stopped = w.needs
          .filter((n) => at.has(n) && /** @type {{ step: number }} */ (at.get(n)).step <= k)
          .map((n) => ({ id: n, .../** @type {{ step: number, rooted: boolean }} */ (at.get(n)) }))
          .sort(sooner)[0];
        if (!stopped) {
          latest = null;
          break;
        }
        if (!latest || stopped.step > latest.step || (stopped.step === latest.step && sooner(stopped, latest) < 0)) latest = stopped;
      }
      if (latest) closing.push({ id, by: latest.id, rooted: latest.rooted });
    }
    for (const c of closing) at.set(c.id, { step: k + 1, by: c.by, rooted: c.rooted });
    if (closing.length) last = k + 1;
  }
  return at;
}

/**
 * Why an item is closed: shortest paths through closed items and usable ways,
 * ending at a closed item with no usable way.
 * @param {Run} run
 * @param {{ id: string, open: Iterable<string> | Map<string, unknown>, extra?: string[], off?: string[], fresh?: boolean, allowSlow?: boolean, limit?: number }} args
 * @returns {Step[][]}
 */
export function why(run, { id, open, extra = [], off = [], fresh = false, allowSlow = false, limit = 5 }) {
  const ids = idsOf(open);
  if (ids.includes(id)) return [];
  return run(Q.why, { id, open: ids, extra, off, fresh, allowSlow, limit }).rows.map((r) => r.chain);
}

/**
 * Rings of closed items that need each other. Rotations are merged, figure-eights dropped.
 * @param {Run} run
 * @param {{ open: Iterable<string> | Map<string, unknown>, extra?: string[], off?: string[], fresh?: boolean, allowSlow?: boolean }} args
 * @returns {string[][]}
 */
export function rings(run, { open, extra = [], off = [], fresh = false, allowSlow = false }) {
  const rows = run(Q.rings, { open: idsOf(open), extra, off, fresh, allowSlow }).rows;
  /** @type {Map<string, string[]>} */
  const seen = new Map();
  for (const { ring } of rows) {
    const ids = ring.slice(0, -1);
    if (new Set(ids).size !== ids.length) continue;
    const key = [...ids].sort().join(">");
    if (!seen.has(key)) seen.set(key, ids);
  }
  return [...seen.values()];
}

/**
 * "If you add one thing": candidates ranked by how many accounts they open.
 * (item) prepare one root the person does not have: hold it and add the off, addable ways that need it
 *        and no other missing root; ways already on that need it start working too.
 * (way)  set up one off, addable way whose needs include no missing root.
 * Candidates that raise neither count are dropped.
 * With a scenario, "set up" means on or in extra and not in off; a candidate's ways are taken out of off.
 * Each candidate also lists the accounts open with it (`opens`).
 * @param {Run} run
 * @param {{ held?: string[], extra?: string[], off?: string[], fresh?: boolean }} scene
 */
export function suggest(run, { held, extra = [], off = [], fresh = false } = {}) {
  const h = [...new Set(held ?? defaultHeld(run))];
  const items = listItems(run);
  const accounts = new Set(items.filter((i) => i.kind === "account").map((i) => i.id));
  /** @param {Map<string, unknown>} open */
  const countAccounts = (open) => {
    let n = 0;
    for (const id of open.keys()) if (accounts.has(id)) n += 1;
    return n;
  };
  // Counted wave by wave (about ten times faster on WASM than the one-statement cascade).
  // The cascade only ever adds, and a candidate only adds held items and usable ways,
  // so each run starts from what is already known to open.
  const reach = (/** @type {string[]} */ start, /** @type {string[]} */ add, /** @type {Iterable<string>} */ slowStart = []) => {
    const scene = { extra: [...new Set([...extra, ...add])], off: off.filter((id) => !add.includes(id)), fresh };
    const fast = cascade(run, { ...scene, held: start, allowSlow: false }).open;
    const slow = cascade(run, { ...scene, held: [...fast.keys(), ...slowStart], allowSlow: true }).open;
    return { fast, slow };
  };

  const ways = listWays(run);
  const missing = new Set(listRoots(run).filter((r) => !r.have).map((r) => r.id));
  const byName = new Map(items.map((i) => [i.id, i]));
  const setUp = (/** @type {import('./schema.js').Way} */ w) => (w.on || extra.includes(w.id)) && !off.includes(w.id);
  const addable = (/** @type {import('./schema.js').Way} */ w) => !setUp(w) && w.addable === true;

  const candidates = ways
    .filter((w) => addable(w) && !w.needs.some((n) => missing.has(n)))
    .map((w) => ({
      type: "way",
      id: w.id,
      add: [],
      ways: [w.id],
      text: `${byName.get(w.of)?.name ?? w.of}: ${w.label}`,
      text_ja: `${byName.get(w.of)?.name_ja ?? w.of}: ${w.label_ja}`,
    }));
  for (const r of [...missing].sort()) {
    const it = byName.get(r);
    if (it?.kind === "factor") continue; // a link item, not something to prepare
    const group = ways
      .filter((w) => addable(w) && w.needs.includes(r) && !w.needs.some((n) => n !== r && missing.has(n)))
      .map((w) => w.id);
    candidates.push({ type: "item", id: r, add: [r], ways: group, text: it?.name ?? r, text_ja: it?.name_ja ?? r });
  }

  const base = reach(h, []);
  const now0 = countAccounts(base.fast);
  const later0 = countAccounts(base.slow);
  return candidates
    .map((c) => {
      const got = reach([...base.fast.keys(), ...c.add], c.ways, base.slow.keys());
      return {
        ...c,
        now: { before: now0, after: countAccounts(got.fast) },
        later: { before: later0, after: countAccounts(got.slow) },
        // the accounts open with it: right away, and only after a wait
        opens: {
          now: [...got.fast.keys()].filter((id) => accounts.has(id)),
          later: [...got.slow.keys()].filter((id) => accounts.has(id) && !got.fast.has(id)),
        },
      };
    })
    .filter((c) => c.now.after > c.now.before || c.later.after > c.later.before)
    .sort(
      (a, b) =>
        b.now.after - a.now.after ||
        b.later.after - a.later.after ||
        a.ways.length - b.ways.length ||
        a.id.localeCompare(b.id),
    );
}
