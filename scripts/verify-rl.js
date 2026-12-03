// Open a .rl file read-only in this process and print counts and a summary per demo scene.
//   node scripts/verify-rl.js <file.rl>
import { existsSync } from "node:fs";
import { openFile } from "../src/engine/native.js";
import { counts, defaultHeld } from "../src/core/store.js";
import { assess, cascadeOneShot } from "../src/core/cascade.js";
import { AGENT_GUIDE } from "../src/core/portable.js";
import { demo } from "../src/data/demo.js";

const path = process.argv[2];
if (!path || !existsSync(path)) {
  console.error(`Usage: node scripts/verify-rl.js <file.rl>  (not found: ${path})`);
  process.exit(2);
}
const { run } = openFile(path, { readOnly: true });

const c = counts(run);
const meta = run("MATCH (m:Meta) RETURN m.app AS app, m.schema AS schema, m.exported AS exported").rows[0] ?? null;
const guide = run("MATCH (m:Meta) RETURN m.guide AS guide").rows[0]?.guide ?? null;
const roots = defaultHeld(run);
const leftover = run("MATCH (n) WHERE n._eid IS NOT NULL RETURN count(n) AS n").rows[0].n;
console.log(JSON.stringify({ file: path, ...c, meta, guideChars: guide?.length ?? 0, roots, leftoverEids: leftover }));

// An agent gets no other instruction than the guide on Meta.
const guideOk = guide === AGENT_GUIDE;
console.log(`  guide on Meta: ${guide === null ? "missing" : guideOk ? "same as AGENT_GUIDE" : "differs from AGENT_GUIDE"}`);
let ok = leftover === 0 && guideOk;
for (const [name, held] of Object.entries(demo.scenes)) {
  const unknown = held.filter((id) => !roots.includes(id));
  const a = assess(run, { held });
  const oneShot = cascadeOneShot(run, { held });
  const fastIds = [...a.fast.open.keys()];
  const same = oneShot.length === fastIds.length && fastIds.every((id) => oneShot.includes(id));
  if (!same || unknown.length) ok = false;
  const status = (/** @type {string} */ s) =>
    a.items.filter((i) => i.kind === "account" && i.status === s).map((i) => i.id).join(", ") || "-";
  console.log(`Scene: ${name} (not held: ${roots.filter((r) => !held.includes(r)).join(", ") || "-"})`);
  if (unknown.length) console.log(`  scene ids that are not roots: ${unknown.join(", ")}`);
  console.log(`  accounts ${a.accounts.total}: now ${a.accounts.now}, later ${a.accounts.later}, never ${a.accounts.never}`);
  console.log(`  waves without counter: ${a.fast.waves.map((w) => w.length).join(" / ")}`);
  console.log(`  waves with counter:    ${a.slow.waves.map((w) => w.length).join(" / ")}`);
  console.log(`  later: ${status("later")}`);
  console.log(`  never: ${status("never")}`);
  console.log(`  one-shot matches waves: ${same}`);
}
if (!ok) process.exitCode = 1;
