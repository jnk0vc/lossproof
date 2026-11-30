// Shared test helpers: a fresh persona DB and a query-free reference cascade.
import { openMemory } from "../src/engine/wasm-node.js";
import { init, loadPersona, defaultHeld, listRoots } from "../src/core/store.js";
import { persona } from "./fixtures/persona.js";

export function freshPersona() {
  const { run } = openMemory();
  init(run);
  loadPersona(run, persona);
  return run;
}

/**
 * Reference cascade over plain data. Returns Map<id, wave>.
 * @param {import('../src/core/schema.js').Persona} data
 * @param {{ held: string[], extra?: string[], allowSlow?: boolean }} scene
 */
export function reference(data, { held, extra = [], allowSlow = false }) {
  const wave = new Map(held.map((id) => [id, 0]));
  for (let k = 1; k < 1000; k += 1) {
    const add = data.items
      .filter((it) => !wave.has(it.id))
      .filter((it) =>
        data.ways.some(
          (w) =>
            w.of === it.id &&
            (w.on || extra.includes(w.id)) &&
            (allowSlow || !w.slow) &&
            w.needs.every((n) => wave.has(n)),
        ),
      )
      .map((it) => it.id);
    if (!add.length) break;
    for (const id of add) wave.set(id, k);
  }
  return wave;
}

export const ACCOUNTS = new Set(persona.items.filter((i) => i.kind === "account").map((i) => i.id));
export const countAccounts = (/** @type {Iterable<string>} */ ids) => [...ids].filter((id) => ACCOUNTS.has(id)).length;

/** Scenes over every root, prepared or not (the fixed counts were made this way). */
export function scenes(run) {
  const roots = listRoots(run).map((r) => r.id);
  return {
    all: roots,
    noPhone: roots.filter((r) => r !== "phone"),
    noPhoneNoLaptop: roots.filter((r) => r !== "phone" && r !== "laptop"),
  };
}

/** Scenes over the roots the person has. */
export function haveScenes(run) {
  const roots = defaultHeld(run);
  return {
    all: roots,
    noPhone: roots.filter((r) => r !== "phone"),
    noPhoneNoLaptop: roots.filter((r) => r !== "phone" && r !== "laptop"),
  };
}

export const codesWays = persona.ways.filter((w) => w.needs.includes("codes")).map((w) => w.id);
