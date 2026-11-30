// Reading and writing facts. Scene state (held / open / wave) is never stored.
import { Q } from "./queries.js";
import {
  APP, SCHEMA_VERSION, CONSTRAINTS, ITEM, labelFor, checkItem, checkWay, itemProps, wayProps,
} from "./schema.js";

/** @typedef {import('./schema.js').Run} Run */
/** @typedef {import('./schema.js').Item} Item */
/** @typedef {import('./schema.js').Way} Way */
/** @typedef {import('./schema.js').Persona} Persona */
/** @typedef {import('./schema.js').Dump} Dump */

/** @param {Run} run */
function constraints(run) {
  for (const q of CONSTRAINTS) run(q);
}

/** Constraints and the Meta node. @param {Run} run */
export function init(run) {
  constraints(run);
  run(Q.meta, { app: APP, schema: SCHEMA_VERSION });
}

/** @param {Run} run @param {string[]} ids */
function requireItems(run, ids) {
  const have = new Set(run(Q.itemIds).rows[0]?.ids ?? []);
  const missing = ids.filter((id) => !have.has(id));
  if (missing.length) throw new Error(`Unknown item id: ${missing.join(", ")}`);
}

/** Bulk load into an initialized, empty graph. @param {Run} run @param {Persona} persona */
export function loadPersona(run, persona) {
  const items = persona.items.map((it) => {
    checkItem(it);
    return { labels: [ITEM, labelFor(it.kind)], props: itemProps(it) };
  });
  const ids = new Set(persona.items.map((i) => i.id));
  const ways = persona.ways.map((w) => {
    checkWay(w);
    for (const id of [w.of, ...w.needs]) if (!ids.has(id)) throw new Error(`Way ${w.id}: unknown item ${id}`);
    return { of: w.of, needs: w.needs, props: wayProps(w) };
  });
  run(Q.loadItems, { items });
  run(Q.loadWays, { ways });
  return counts(run);
}

/** Create or update an item. @param {Run} run @param {Item} item */
export function putItem(run, item) {
  checkItem(item);
  run(Q.putItem, { props: itemProps(item), label: labelFor(item.kind) });
}

/** Create or update a way and replace its NEEDS. @param {Run} run @param {Way} way */
export function putWay(run, way) {
  checkWay(way);
  requireItems(run, [way.of, ...way.needs]);
  const props = wayProps(way);
  run(Q.putWayNode, { of: way.of, props });
  if (props.source === null) run(Q.clearSource, { id: way.id });
  if (way.needs.length) run(Q.putWayNeeds, { id: way.id, needs: [...new Set(way.needs)] });
}

/** @param {Run} run @param {string} wayId @param {boolean} on */
export function setWayOn(run, wayId, on) {
  const n = run(Q.setWayOn, { id: wayId, on: Boolean(on) }).rows[0]?.n ?? 0;
  if (!n) throw new Error(`Unknown way id: ${wayId}`);
}

/** @param {Run} run @param {string} wayId */
export function removeWay(run, wayId) {
  run(Q.removeWay, { id: wayId });
}

/**
 * Remove an item, the ways into it, and the ways that need it
 * (a way missing one of its needs could never work, so it is removed rather than loosened).
 * @param {Run} run @param {string} itemId
 */
export function removeItem(run, itemId) {
  run(Q.removeItemWays, { id: itemId });
  run(Q.removeItemNode, { id: itemId });
}

/** @param {Run} run @returns {{ nodes: number, rels: number }} */
export function counts(run) {
  const r = run(Q.counts).rows[0];
  return { nodes: Number(r.nodes), rels: Number(r.rels) };
}

/** @param {Run} run @returns {Dump} */
export function dump(run) {
  return { nodes: run(Q.dumpNodes).rows, rels: run(Q.dumpRels).rows };
}

/** Load a dump into an empty database. @param {Run} run @param {Dump} data */
export function restore(run, data) {
  if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.rels)) {
    throw new Error("Dump must have 'nodes' and 'rels' arrays");
  }
  const before = counts(run);
  if (before.nodes) throw new Error(`restore needs an empty database (found ${before.nodes} nodes)`);
  constraints(run);
  run(Q.restoreNodes, { nodes: data.nodes });
  run(Q.restoreRels, { rels: data.rels });
  run(Q.restoreClean);
  const after = counts(run);
  if (after.nodes !== data.nodes.length || after.rels !== data.rels.length) {
    throw new Error(`restore mismatch: got ${JSON.stringify(after)}, dump has ${data.nodes.length}/${data.rels.length}`);
  }
  return after;
}

/** Items with no way in that the person has (have is not false). @param {Run} run */
export function defaultHeld(run) {
  return run(Q.roots).rows.map((r) => /** @type {string} */ (r.id));
}

/** Every item with no way in, with whether the person has it. @param {Run} run @returns {{ id: string, have: boolean }[]} */
export function listRoots(run) {
  return run(Q.allRoots).rows.map((r) => ({ id: r.id, have: r.have === true }));
}

/** Mark a root as had or not. @param {Run} run @param {string} itemId @param {boolean} have */
export function setHave(run, itemId, have) {
  if (typeof have !== "boolean") throw new Error(`Item ${itemId}: have must be true or false`);
  if (!listRoots(run).some((r) => r.id === itemId)) {
    const known = run(Q.itemIds).rows[0]?.ids ?? [];
    throw new Error(known.includes(itemId) ? `Item ${itemId} is not a root` : `Unknown item id: ${itemId}`);
  }
  run(Q.setHave, { id: itemId, have });
}

/** Drop optional props that are not set. @param {Record<string, any>} row @param {string[]} keep */
const compact = (row, keep) =>
  Object.fromEntries(Object.entries(row).filter(([k, v]) => keep.includes(k) || (v !== null && v !== undefined)));

/** @param {Run} run @returns {Item[]} */
export function listItems(run) {
  return /** @type {Item[]} */ (run(Q.items).rows.map((r) => compact(r, ["id", "kind", "name", "name_ja"])));
}

/** @param {Run} run @returns {Way[]} */
export function listWays(run) {
  // NEEDS order is not stored, so sort it for stable output.
  return /** @type {Way[]} */ (
    run(Q.ways).rows.map((w) => ({
      ...compact(w, ["id", "of", "label", "label_ja", "on", "slow", "rank"]),
      source: w.source ?? null,
      needs: [...w.needs].sort(),
    }))
  );
}

/** Catalog service ids that have an account item in the graph. @param {Run} run @returns {string[]} */
export function listServices(run) {
  return run(Q.services).rows.map((r) => /** @type {string} */ (r.id));
}
