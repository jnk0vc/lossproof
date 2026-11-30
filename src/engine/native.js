// Open a .rl file with the native engine and return a `run` function (scripts only).
// While one process has a .rl file open for writing, no other process can open it.
// Read-only opens can share a file. There is no close method.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Database } = require("@relate/relate");

/** Turn BigInt values into Numbers, deeply. @param {unknown} v @returns {any} */
function plain(v) {
  if (typeof v === "bigint") return Number(v);
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  }
  return v;
}

/**
 * @param {string} path
 * @param {{ readOnly?: boolean }} [options]
 * @returns {{ db: any, run: import('../core/schema.js').Run, checkpoint: () => void }}
 */
export function openFile(path, options = {}) {
  const db = Database.open(path, options.readOnly ? { readOnly: true } : undefined);
  const conn = db.connect();
  /** @type {import('../core/schema.js').Run} */
  const run = (query, params) => {
    try {
      return { rows: plain(conn.query(query, params ?? {}).rows) };
    } catch (e) {
      throw new Error(`${/** @type {Error} */ (e).message}\n--- query:\n${query}`, { cause: e });
    }
  };
  return { db, run, checkpoint: () => db.checkpoint() };
}
