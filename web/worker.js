// Works out results off the main thread, so the page keeps responding.
// Import maps do not apply in workers: relate-wasm is loaded by URL from vendor/ (the same files web/index.html maps).
// Requests: { id, type: 'open' | 'quick' | 'result' | 'export', input? }
// 'quick' replies with the scene from a quick search for the worst answers (model.js); 'export' with the dump for AI agents
// (src/core/portable.js).  Replies: { id, ok, value | error }
// The page runs two of these, one for 'quick' and one for 'result' and 'export', each with its own database.
// Only the last of the 'result' requests waiting is worked out; the older ones get { id, ok: true, value: null }.
import { openMemoryWith } from '../src/engine/wasm-memory.js';
import { createModel } from './model.js';
import { latestResultOnly } from './latest.js';

const PACKAGE = new URL('../vendor/relate-wasm/', import.meta.url);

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
  quick: async ({ input }) => (await model()).quick(input),
  result: async ({ input }) => (await model()).result(input),
  export: async ({ input }) => (await model()).exportDump(input)
};

async function work({ id, type, ...args }) {
  try {
    const handler = Object.hasOwn(handlers, type) ? handlers[type] : null;
    if (!handler) throw new Error(`Unknown request: ${type}`);
    self.postMessage({ id, ok: true, value: await handler(args) });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.stack || err.message : String(err) });
  }
}

const receive = latestResultOnly(work, ({ id }) => self.postMessage({ id, ok: true, value: null }));
self.addEventListener('message', (event) => receive(event.data || {}));
