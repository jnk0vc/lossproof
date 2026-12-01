// Open an in-memory WASM database in the browser and return a `run` function (same use as wasm-node.js).
// "@relate/relate-wasm" is resolved by an import map, e.g.
//   { "imports": { "@relate/relate-wasm": "/node_modules/@relate/relate-wasm/relate.js" } }
// In a module worker (no import maps), import the package by URL and use wasm-memory.js directly.
import { initSync, RelateDb } from "@relate/relate-wasm";
import { openMemoryWith } from "./wasm-memory.js";

/**
 * @param {string | URL} wasmUrl where relate_bg.wasm is served
 * @returns {Promise<{ db: RelateDb, run: import('../core/schema.js').Run }>}
 */
export function openMemory(wasmUrl) {
  return openMemoryWith({ initSync, RelateDb }, wasmUrl);
}
