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
