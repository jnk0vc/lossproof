// Open an in-memory WASM database under Node and return a `run` function.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { initSync, RelateDb } from "@relate/relate-wasm";

let ready = false;

/** @returns {{ db: RelateDb, run: import('../core/schema.js').Run }} */
export function openMemory() {
  if (!ready) {
    const wasm = fileURLToPath(import.meta.resolve("@relate/relate-wasm/relate_bg.wasm"));
    initSync({ module: readFileSync(wasm) });
    ready = true;
  }
  const db = new RelateDb();
  /** @type {import('../core/schema.js').Run} */
  const run = (query, params) => {
    const out = JSON.parse(db.execute(query, params ? JSON.stringify(params) : null));
    if (out.error) throw new Error(`${typeof out.error === "string" ? out.error : JSON.stringify(out.error)}\n--- query:\n${query}`);
    return { rows: out.rows ?? [] };
  };
  return { db, run };
}
