// Open an in-memory WASM database from an already loaded relate-wasm module.
// It reads no bare specifier, so it also runs in a module worker, where import maps do not apply.
// src/engine/wasm-browser.js passes the package as resolved by the page's import map.

/** @typedef {{ initSync: (args: { module: WebAssembly.Module }) => unknown, RelateDb: new () => { execute(query: string, params: string | null): string } }} RelateWasm */

/** One load per relate-wasm module. @type {WeakMap<object, Promise<void>>} */
const ready = new WeakMap();

/**
 * @param {RelateWasm} lib the relate-wasm module (its initSync and RelateDb)
 * @param {string | URL} wasmUrl where relate_bg.wasm is served
 * @returns {Promise<{ db: InstanceType<RelateWasm['RelateDb']>, run: import('../core/schema.js').Run }>}
 */
export async function openMemoryWith({ initSync, RelateDb }, wasmUrl) {
  let loading = ready.get(initSync);
  if (!loading) {
    loading = (async () => {
      const res = await fetch(wasmUrl);
      if (!res.ok) throw new Error(`Could not load ${wasmUrl}: ${res.status} ${res.statusText}`);
      // Compile first: browsers refuse to compile a large module synchronously on the main thread,
      // and initSync accepts an already compiled WebAssembly.Module.
      initSync({ module: await WebAssembly.compile(await res.arrayBuffer()) });
    })().catch((e) => {
      ready.delete(initSync); // let a later call try again
      throw e;
    });
    ready.set(initSync, loading);
  }
  await loading;
  const db = new RelateDb();
  /** @type {import('../core/schema.js').Run} */
  const run = (query, params) => {
    const out = JSON.parse(db.execute(query, params ? JSON.stringify(params) : null));
    if (out.error) throw new Error(`${typeof out.error === "string" ? out.error : JSON.stringify(out.error)}\n--- query:\n${query}`);
    return { rows: out.rows ?? [] };
  };
  return { db, run };
}
