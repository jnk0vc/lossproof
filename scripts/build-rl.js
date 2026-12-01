// Build a .rl file with the native engine.
//   node scripts/build-rl.js --demo <out.rl>         from the fictional demo person and the catalog
//   node scripts/build-rl.js <dump.json> <out.rl>    from a dump() JSON export
import { readFileSync, rmSync, readdirSync, mkdirSync, statSync } from "node:fs";
import { dirname, basename, resolve } from "node:path";
import { openFile } from "../src/engine/native.js";
import { restore, counts } from "../src/core/store.js";
import { checkDump } from "../src/core/schema.js";
import { syncCatalog, applyChoices } from "../src/core/setup.js";
import { demo } from "../src/data/demo.js";

const args = process.argv.slice(2);
const useDemo = args[0] === "--demo";
const [src, dest] = useDemo ? [null, args[1]] : args;
if (!dest || (!useDemo && !src)) {
  console.error("Usage: node scripts/build-rl.js --demo <out.rl> | <dump.json> <out.rl>");
  process.exit(2);
}

let data = null;
if (src) {
  try {
    data = JSON.parse(readFileSync(src, "utf8"));
  } catch (e) {
    console.error(`Cannot read dump ${src}: ${/** @type {Error} */ (e).message}`);
    process.exit(1);
  }
  // Before the output is removed or opened, so a bad file leaves the old one in place.
  try {
    checkDump(data);
  } catch (e) {
    console.error(`Cannot use dump ${src}: ${/** @type {Error} */ (e).message}`);
    process.exit(1);
  }
}

const out = resolve(dest);
const dir = dirname(out);
mkdirSync(dir, { recursive: true });
const name = basename(out);
const siblings = () => readdirSync(dir).filter((f) => f !== name && f.startsWith(name));
for (const f of [name, ...siblings()]) rmSync(resolve(dir, f), { recursive: true, force: true });
const othersBefore = new Set(readdirSync(dir));

const { run, checkpoint } = openFile(out);
if (data) {
  restore(run, data);
} else {
  syncCatalog(run, { services: demo.services });
  applyChoices(run, { on: demo.on });
}
checkpoint();

const c = counts(run);
const st = statSync(out);
const extra = readdirSync(dir).filter((f) => f !== name && !othersBefore.has(f));
console.log(
  JSON.stringify({
    out: dest,
    from: data ? src : "demo",
    ...c,
    kind: st.isDirectory() ? "directory" : "file",
    bytes: st.isDirectory() ? null : st.size,
    sideFiles: extra,
  }),
);
