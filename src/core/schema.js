// Graph schema shared by the browser worker and Node scripts. No node: imports here.

export const APP = "lossproof";
export const SCHEMA_VERSION = 1;

export const ITEM = "Item";
export const WAY = "Way";
export const META = "Meta";
export const ENTER_BY = "ENTER_BY";
export const NEEDS = "NEEDS";

/** Item kind -> second label. */
export const KIND_LABEL = Object.freeze({
  device: "Device",
  object: "Object",
  secret: "Secret",
  factor: "Factor",
  account: "Account",
  person: "Person",
});
export const KINDS = Object.freeze(Object.keys(KIND_LABEL));
export const KIND_LABELS = Object.freeze(Object.values(KIND_LABEL));

export const CONSTRAINTS = Object.freeze([
  "CREATE CONSTRAINT item_id IF NOT EXISTS FOR (i:Item) REQUIRE i.id IS UNIQUE",
  "CREATE CONSTRAINT way_id IF NOT EXISTS FOR (w:Way) REQUIRE w.id IS UNIQUE",
]);

/**
 * @typedef {'device'|'object'|'secret'|'factor'|'account'|'person'} Kind
 * @typedef {'official'|'session'|'typical'} Basis
 *
 * @typedef {object} Item
 * @property {string} id
 * @property {string} name
 * @property {string} name_ja
 * @property {Kind} kind
 * @property {string} [service]           catalog service id (account items only)
 * @property {string|null} [checked]      date the evidence was checked
 * @property {boolean} [catalog]          created from the catalog
 * @property {boolean} [have]             roots only: the person has it or has prepared it (absent = true)
 * @property {string} [last_resort]       what else can be tried (not counted as a way in)
 * @property {string} [last_resort_ja]
 * @property {string} [last_resort_wait]
 * @property {string} [last_resort_source]
 * @property {string} [last_resort_heading]
 *
 * @typedef {object} Way
 * @property {string} id        `<itemId>/<slug>`
 * @property {string} of        the Item this way enters
 * @property {string} label
 * @property {string} label_ja
 * @property {boolean} on       the person has set this way up
 * @property {boolean} slow     not right away: a wait, support or a shop, another person, or a new device
 * @property {number} rank      order within the same Item
 * @property {string|null} source
 * @property {string[]} needs   Item ids that must all be open
 * @property {Basis} [basis]
 * @property {string} [source_heading]
 * @property {string} [evidence]  what the source page says, in one English sentence
 * @property {string} [wait]      the waiting period as written (absent when none)
 * @property {boolean} [catalog]
 * @property {boolean} [addable]  can be added later without changing how other ways work
 *
 * @typedef {{ items: Item[], ways: Way[] }} Persona
 *
 * @typedef {{ eid: string, labels: string[], props: Record<string, unknown> }} DumpNode
 * @typedef {{ s: string, type: string, props: Record<string, unknown>, t: string }} DumpRel
 * @typedef {{ nodes: DumpNode[], rels: DumpRel[] }} Dump
 *
 * @typedef {(query: string, params?: Record<string, unknown>) => { rows: Record<string, any>[] }} Run
 */

/** @param {string} kind */
export function labelFor(kind) {
  const label = KIND_LABEL[/** @type {Kind} */ (kind)];
  if (!label) throw new Error(`Unknown item kind: ${kind}`);
  return label;
}

/** @param {Item} item */
export function checkItem(item) {
  if (!item || typeof item.id !== "string" || !item.id) throw new Error("Item needs a string id");
  labelFor(item.kind);
  if (item.have !== undefined && typeof item.have !== "boolean") throw new Error(`Item ${item.id}: have must be true or false`);
  return item;
}

/** @param {Way} way */
export function checkWay(way) {
  if (!way || typeof way.id !== "string" || !way.id) throw new Error("Way needs a string id");
  if (typeof way.of !== "string" || !way.of) throw new Error(`Way ${way.id} needs 'of'`);
  if (!Array.isArray(way.needs)) throw new Error(`Way ${way.id} needs a 'needs' array`);
  if (way.basis !== undefined && !BASES.includes(way.basis)) throw new Error(`Way ${way.id}: unknown basis ${way.basis}`);
  return way;
}

export const BASES = Object.freeze(["official", "session", "typical"]);

const ITEM_OPTIONAL = Object.freeze([
  "service", "checked", "last_resort", "last_resort_ja", "last_resort_wait", "last_resort_source", "last_resort_heading",
]);
const WAY_OPTIONAL = Object.freeze(["basis", "source_heading", "evidence", "wait"]);

/** Copy the string fields that are set. @param {Record<string, any>} from @param {readonly string[]} keys */
const present = (from, keys) =>
  Object.fromEntries(keys.filter((k) => typeof from[k] === "string" && from[k]).map((k) => [k, from[k]]));

/** Item props as stored on the node. Unset optional props are left out. @param {Item} item */
export const itemProps = (item) => ({
  id: item.id,
  name: item.name ?? item.id,
  name_ja: item.name_ja ?? item.name ?? item.id,
  kind: item.kind,
  ...present(item, ITEM_OPTIONAL),
  ...(item.catalog === true ? { catalog: true } : {}),
  ...(typeof item.have === "boolean" ? { have: item.have } : {}),
});

/** Way props as stored on the node. @param {Way} way */
export const wayProps = (way) => ({
  id: way.id,
  label: way.label ?? way.id,
  label_ja: way.label_ja ?? way.label ?? way.id,
  on: way.on !== false,
  slow: way.slow === true,
  rank: Number.isInteger(way.rank) ? way.rank : 0,
  source: way.source ?? null,
  ...present(way, WAY_OPTIONAL),
  ...(way.catalog === true ? { catalog: true } : {}),
  ...(typeof way.addable === "boolean" ? { addable: way.addable } : {}),
});
