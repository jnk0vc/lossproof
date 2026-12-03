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
 * @property {string} [last_resort_wait_ja]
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
 * @property {string} [wait]      how long, as a short phrase that reads after "after" (absent when none)
 * @property {string} [wait_ja]   the same wait in Japanese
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

const MAX_NODES = 5000;
const MAX_RELS = 20000;
const MAX_EID = 200;
const MAX_STRING = 16000; // room for the agent guide on Meta (about 11000)
const MAX_LIST = 200;
const PROP_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Relationship type -> [start label, end label], as dump() writes them. */
const REL_ENDS = Object.freeze({ [ENTER_BY]: [ITEM, WAY], [NEEDS]: [WAY, ITEM] });

/** @param {unknown} v */
const isPlain = (v) => typeof v === "object" && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

/** @param {unknown} v */
const scalarOk = (v) =>
  v === null || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) ||
  (typeof v === "string" && v.length <= MAX_STRING);

/** @param {unknown} props @param {string} where */
function checkProps(props, where) {
  if (!isPlain(props)) throw new Error(`${where}: props must be an object`);
  for (const [k, v] of Object.entries(/** @type {object} */ (props))) {
    if (!PROP_KEY.test(k) || k === "_eid") throw new Error(`${where}: bad property name ${JSON.stringify(k)}`);
    const ok = Array.isArray(v) ? v.length <= MAX_LIST && v.every((x) => !Array.isArray(x) && scalarOk(x)) : scalarOk(v);
    if (!ok) throw new Error(`${where}: bad value for property "${k}"`);
  }
}

/** Labels dump() writes: Meta, Way, or Item with one kind label. @param {unknown} labels */
function labelKind(labels) {
  if (!Array.isArray(labels) || !labels.length || !labels.every((l) => typeof l === "string")) return null;
  if (labels.length === 1 && (labels[0] === META || labels[0] === WAY)) return labels[0];
  if (labels.length === 2 && labels.includes(ITEM) && labels.some((l) => KIND_LABELS.includes(l))) return ITEM;
  return null;
}

/**
 * Check a dump read from outside before restore() writes it. Throws an Error that says where it is wrong.
 * @param {unknown} data
 * @returns {Dump}
 */
export function checkDump(data) {
  if (!isPlain(data)) throw new Error("Dump must be an object");
  const { nodes, rels } = /** @type {any} */ (data);
  if (!Array.isArray(nodes) || !Array.isArray(rels)) throw new Error("Dump must have 'nodes' and 'rels' arrays");
  if (nodes.length > MAX_NODES) throw new Error(`Dump has ${nodes.length} nodes (at most ${MAX_NODES})`);
  if (rels.length > MAX_RELS) throw new Error(`Dump has ${rels.length} rels (at most ${MAX_RELS})`);

  /** @type {Map<string, string>} eid -> ITEM | WAY | META */
  const kinds = new Map();
  /** @type {Record<string, Set<string>>} */
  const ids = { [ITEM]: new Set(), [WAY]: new Set() };
  const metas = [];
  nodes.forEach((n, k) => {
    const where = `Dump node ${k}`;
    if (!isPlain(n)) throw new Error(`${where}: must be an object`);
    if (typeof n.eid !== "string" || !n.eid || n.eid.length > MAX_EID) throw new Error(`${where}: eid must be a string of 1 to ${MAX_EID} characters`);
    if (kinds.has(n.eid)) throw new Error(`${where}: duplicate eid ${JSON.stringify(n.eid)}`);
    const kind = labelKind(n.labels);
    if (!kind) throw new Error(`${where}: unknown labels ${JSON.stringify(n.labels)}`);
    checkProps(n.props, where);
    if (kind === META) metas.push(n);
    else {
      // The id constraints would reject these halfway through the restore.
      const id = n.props.id;
      if (typeof id !== "string" || !id) throw new Error(`${where}: ${kind} needs a string id`);
      if (ids[kind].has(id)) throw new Error(`${where}: duplicate ${kind} id ${JSON.stringify(id)}`);
      ids[kind].add(id);
    }
    kinds.set(n.eid, kind);
  });

  rels.forEach((r, k) => {
    const where = `Dump rel ${k}`;
    if (!isPlain(r)) throw new Error(`${where}: must be an object`);
    const ends = Object.hasOwn(REL_ENDS, r.type) ? REL_ENDS[/** @type {keyof typeof REL_ENDS} */ (r.type)] : null;
    if (!ends) throw new Error(`${where}: unknown type ${JSON.stringify(r.type)}`);
    for (const [end, want] of [[r.s, ends[0]], [r.t, ends[1]]]) {
      if (typeof end !== "string" || !kinds.has(end)) throw new Error(`${where}: no node with eid ${JSON.stringify(end)}`);
      if (kinds.get(end) !== want) throw new Error(`${where}: ${r.type} must go from ${ends[0]} to ${ends[1]}`);
    }
    checkProps(r.props, where);
  });

  if (metas.length !== 1) throw new Error(`Dump needs exactly one Meta node (found ${metas.length})`);
  const { app, schema } = metas[0].props;
  if (app !== APP || schema !== SCHEMA_VERSION) {
    throw new Error(`Dump was made by another version (app ${JSON.stringify(app)}, schema ${JSON.stringify(schema)}; this is ${APP} schema ${SCHEMA_VERSION})`);
  }
  return /** @type {Dump} */ (data);
}

const ITEM_OPTIONAL = Object.freeze([
  "service", "checked", "last_resort", "last_resort_ja", "last_resort_wait", "last_resort_wait_ja", "last_resort_source", "last_resort_heading",
]);
const WAY_OPTIONAL = Object.freeze(["basis", "source_heading", "evidence", "wait", "wait_ja"]);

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
