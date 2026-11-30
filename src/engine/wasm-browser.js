// Open an in-memory WASM database in the browser and return a `run` function (same use as wasm-node.js).
// "@relate/relate-wasm" is resolved by an import map, e.g.
//   { "imports": { "@relate/relate-wasm": "/node_modules/@relate/relate-wasm/relate.js" } }
import { initSync, RelateDb } from "@relate/relate-wasm";

/** @type {Promise<void> | null} */
let ready = null;

/**
 * @param {string | URL} wasmUrl where relate_bg.wasm is served
 * @returns {Promise<{ db: RelateDb, run: import('../core/schema.js').Run }>}
 */
export async function openMemory(wasmUrl) {
  ready ??= (async () => {
    const res = await fetch(wasmUrl);
    if (!res.ok) throw new Error(`Could not load ${wasmUrl}: ${res.status} ${res.statusText}`);
    // Compile first: browsers refuse to compile a large module synchronously on the main thread,
    // and initSync accepts an already compiled WebAssembly.Module.
    initSync({ module: await WebAssembly.compile(await res.arrayBuffer()) });
  })().catch((e) => {
    ready = null; // let a later call try again
    throw e;
  });
  await ready;
  const db = new RelateDb();
  /** @type {import('../core/schema.js').Run} */
  const run = (query, params) => {
    const out = JSON.parse(db.execute(query, params ? JSON.stringify(params) : null));
    if (out.error) throw new Error(`${typeof out.error === "string" ? out.error : JSON.stringify(out.error)}\n--- query:\n${query}`);
    return { rows: out.rows ?? [] };
  };
  return { db, run };
}
