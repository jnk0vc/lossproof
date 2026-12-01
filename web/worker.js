// Works out results off the main thread, so the glass keeps moving.
// Import maps do not apply in workers: relate-wasm is loaded by URL (the same files web/index.html maps).
// Requests: { id, type: 'open' | 'sync' | 'result' | 'export', services?, input? }
// 'export' replies with the dump for AI agents (src/core/portable.js).  Replies: { id, ok, value | error }
import { openMemoryWith } from '../src/engine/wasm-memory.js';
import { createModel } from './model.js';

const PACKAGE = new URL('../node_modules/@relate/relate-wasm/', import.meta.url);

/** @type {Promise<ReturnType<typeof createModel>> | null} */
let modelReady = null;

function model() {
  modelReady ??= (async () => {
    const lib = await import(new URL('relate.js', PACKAGE).href);
    const { run } = await openMemoryWith(lib, new URL('relate_bg.wasm', PACKAGE));
    return createModel(run);
  })().catch((err) => {
    modelReady = null; // a later request tries again
    throw err;
  });
  return modelReady;
}

const handlers = {
  open: async () => {
    await model();
    return null;
  },
  sync: async ({ services }) => {
    (await model()).sync(services);
    return null;
  },
  result: async ({ input }) => {
    const { scene, ...value } = (await model()).result(input); // the scene stays here; the page does not use it
    return value;
  },
  export: async ({ input }) => (await model()).exportDump(input)
};

self.addEventListener('message', async (event) => {
  const { id, type, ...args } = event.data || {};
  try {
    const handler = Object.hasOwn(handlers, type) ? handlers[type] : null;
    if (!handler) throw new Error(`Unknown request: ${type}`);
    self.postMessage({ id, ok: true, value: await handler(args) });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.stack || err.message : String(err) });
  }
});
