// Bring the graph in line with the catalog: base items plus the chosen services.
import { BASE, SERVICES, getService } from "../catalog/index.js";
import {
  init, listItems, listWays, listServices, listRoots, putItem, putWay, removeItem, removeWay, setWayOn, setHave,
} from "./store.js";
import { itemProps, wayProps } from "./schema.js";

/** @typedef {import('./schema.js').Run} Run */
/** @typedef {import('./schema.js').Item} Item */
/** @typedef {import('./schema.js').Way} Way */

/** @param {import('../catalog/index.js').Service} s @returns {Item} */
function accountItem(s) {
  const lr = s.lastResort;
  return {
    id: s.id,
    kind: "account",
    name: s.name,
    name_ja: s.name_ja,
    service: s.id,
    ...(s.checked ? { checked: s.checked } : {}),
    ...(lr
      ? {
          last_resort: lr.text,
          last_resort_ja: lr.text_ja,
          ...(lr.wait ? { last_resort_wait: lr.wait } : {}),
          ...(lr.wait_ja ? { last_resort_wait_ja: lr.wait_ja } : {}),
          last_resort_source: lr.source,
          last_resort_heading: lr.heading,
        }
      : {}),
    catalog: true,
  };
}

/**
 * Plain data for base + the chosen services, with each way's default `on`.
 * Ways whose `of` or needs are not among the items are left out and listed in `skipped`.
 * @param {string[]} services
 * @returns {{ items: Item[], ways: Way[], skipped: string[] }}
 */
export function catalogData(services) {
  if (!Array.isArray(services)) throw new Error("services must be an array of service ids");
  const chosen = new Set(services.map((id) => getService(id).id));
  const picked = SERVICES.filter((s) => chosen.has(s.id)); // catalog order keeps output stable
  /** @type {Item[]} */
  const items = [
    ...BASE.items.map((it) => ({ ...it, catalog: true })),
    ...picked.flatMap((s) => [accountItem(s), ...s.items.map((it) => ({ ...it, catalog: true }))]),
  ];
  const ids = new Set(items.map((i) => i.id));
  const all = [...BASE.ways, ...picked.flatMap((s) => s.ways)];
  /** @type {Map<string, number>} */
  const rank = new Map();
  /** @type {Way[]} */
  const ways = [];
  const skipped = [];
  for (const w of all) {
    if (![w.of, ...w.needs].every((id) => ids.has(id))) {
      skipped.push(w.id);
      continue;
    }
    const r = rank.get(w.of) ?? 0;
    rank.set(w.of, r + 1);
    const { claims, ...rest } = w;
    ways.push({ ...rest, source: w.source ?? null, rank: r, catalog: true });
  }
  return { items, ways, skipped };
}

const sameJson = (/** @type {object} */ a, /** @type {object} */ b) =>
  JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/**
 * Make the graph hold base + the chosen services. Safe to call again with the same or other services.
 * Existing ways keep their `on` and existing items their `have`; catalog items and ways no longer chosen are removed.
 * @param {Run} run
 * @param {{ services: string[] }} args
 * @returns {{ items: string[], ways: string[], skipped: string[], removed: string[] }}
 */
export function syncCatalog(run, { services }) {
  const want = catalogData(services);
  init(run);

  const itemIds = new Set(want.items.map((i) => i.id));
  const wayIds = new Set(want.ways.map((w) => w.id));
  const beforeItems = listItems(run);
  const beforeWays = listWays(run);
  for (const w of beforeWays) if (w.catalog && !wayIds.has(w.id)) removeWay(run, w.id);
  for (const it of beforeItems) if (it.catalog && !itemIds.has(it.id)) removeItem(run, it.id);

  const haveItems = new Map(listItems(run).map((i) => [i.id, i]));
  for (const it of want.items) {
    const have = haveItems.get(it.id);
    const item = have && typeof have.have === "boolean" ? { ...it, have: have.have } : it; // keep the person's choice
    if (!have || !sameJson(have, itemProps(item))) putItem(run, item);
  }

  const haveWays = new Map(listWays(run).map((w) => [w.id, w]));
  for (const w of want.ways) {
    const have = haveWays.get(w.id);
    const way = have ? { ...w, on: have.on } : w; // keep the person's choice
    const next = { ...wayProps(way), of: way.of, needs: [...new Set(way.needs)].sort() };
    if (!have || !sameJson(have, next)) putWay(run, way);
  }

  const afterItems = new Set(listItems(run).map((i) => i.id));
  const afterWays = new Set(listWays(run).map((w) => w.id));
  const removed = [
    ...beforeItems.map((i) => i.id).filter((id) => !afterItems.has(id)),
    ...beforeWays.map((w) => w.id).filter((id) => !afterWays.has(id)),
  ];
  return { items: [...itemIds], ways: [...wayIds], skipped: want.skipped, removed };
}

/** Catalog services in the graph. @param {Run} run @returns {string[]} */
export function selectedServices(run) {
  return listServices(run);
}

/** @param {unknown} map @param {string} name @param {Set<string>} known @param {string} what */
function checkChoices(map, name, known, what) {
  if (map === undefined) return [];
  if (!map || typeof map !== "object") throw new Error(`${name} must be an object of { id: boolean }`);
  const entries = Object.entries(map);
  const unknown = entries.map(([id]) => id).filter((id) => !known.has(id));
  if (unknown.length) throw new Error(`Unknown ${what} id: ${unknown.join(", ")}`);
  for (const [id, value] of entries) {
    if (typeof value !== "boolean") throw new Error(`${id}: ${name} must be true or false`);
  }
  return entries;
}

/**
 * Set ways on or off and roots had or not, in one go. Bad input throws before anything changes.
 * @param {Run} run
 * @param {{ on?: Record<string, boolean>, have?: Record<string, boolean> }} args
 */
export function applyChoices(run, { on, have } = {}) {
  const ways = checkChoices(on, "on", new Set(listWays(run).map((w) => w.id)), "way");
  const roots = checkChoices(have, "have", new Set(listRoots(run).map((r) => r.id)), "root");
  for (const [id, value] of ways) setWayOn(run, id, value);
  for (const [id, value] of roots) setHave(run, id, value);
}
