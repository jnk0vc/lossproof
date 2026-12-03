// Writes what the comparison needs, from the core (no model involved), for two sizes of the same fictional person:
//   small  the demo person, seven services: the graph is demo/demo.rl
//   large  the same choices over every service in the catalog: the graph is eval/large/graph.rl (built here)
// For each: key.json (the right answers), prompt-graph.txt (the task for a model that has the graph over MCP)
// and prompt-text.txt (the task for a model that has the same facts as plain text and no query tool).
// Run: npm run eval:make   (building large/graph.rl needs the relate CLI, like npm run demo:build)
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { openMemory } from "../src/engine/wasm-node.js";
import { init, dump, listItems, listWays, listRoots } from "../src/core/store.js";
import { syncCatalog, applyChoices } from "../src/core/setup.js";
import { buildDemo, writeGuide } from "../src/core/portable.js";
import { SERVICES } from "../src/catalog/index.js";
import { demo } from "../src/data/demo.js";
import { QUESTIONS } from "./questions.js";

/** @typedef {import('../src/core/schema.js').Run} Run */

const SETS = {
  small: (/** @type {Run} */ run) => buildDemo(run),
  large: (/** @type {Run} */ run) => {
    syncCatalog(run, { services: SERVICES.map((s) => s.id) });
    applyChoices(run, { on: demo.on });
    writeGuide(run);
  },
};

const format = `Answer with one JSON object and nothing else: {"q1": [...], "q2": [...], ..., "q10": ...}.
Each answer is a list of ids exactly as they appear in the data (an empty list when nothing qualifies).
When the data does not say, the answer is the string "unknown" instead of a list. Do not guess.`;

for (const [name, build] of Object.entries(SETS)) {
  const { run } = openMemory();
  init(run);
  build(run);

  const key = Object.fromEntries(QUESTIONS.map((q) => {
    const want = q.expect(run);
    return [q.id, want === "unknown" ? want : [...want].sort()];
  }));

  const roots = new Map(listRoots(run).map((r) => [r.id, r.have]));
  const itemLines = listItems(run).map((i) => {
    const hand = roots.has(i.id) ? (roots.get(i.id) ? "yes" : "no") : "no (it has ways in)";
    return `- ${i.id} | ${i.kind} | ${i.name} | at hand: ${hand}`;
  });
  const wayLines = listWays(run).map((w) =>
    `- ${w.id} | into: ${w.of} | needs: ${w.needs.join(", ")} | set up: ${w.on ? "yes" : "no"} | slow: ${w.slow ? `yes (${w.wait ?? "a wait"})` : "no"} | can be added: ${w.addable === true ? "yes" : "no"} | ${w.label}`);
  const questions = QUESTIONS.map((q) => `${q.id}. ${q.ask}`).join("\n");

  const graph = `You are helping one person understand how they get into their own accounts.
You have a read-only graph database over MCP (server "lossproof": get_schema and read_cypher).
The database explains itself: read the guide stored on its Meta node first (MATCH (m:Meta) RETURN m.guide), then answer from query results.

Questions:
${questions}

${format}
`;

  const text = `You are helping one person understand how they get into their own accounts.
You have no tools. Everything known is written below.

How to read it:
- An item is an account, a device, a secret, an object, a person, or a link such as the phone number or the inbox.
- A way is one method of getting into the item after "into:". It works only when every item after "needs:" is open.
- At hand means the person has it. What a question says is lost is not at hand.
- A way is usable when it is set up. A slow way is usable only when the question allows a wait.
- An item is open when it is at hand, or when at least one usable way into it has all of its needs open. Apply this again and again until nothing more opens.
- "Right away" means open without any slow way. "After a wait" means open once slow ways are allowed, but not right away. "Not at all" means not open even then.
- Preparing an item beforehand means: it is at hand, and every way that is not set up, can be added, needs that item, and needs no other item that has no way in and is not at hand, is set up. Preparing a way means that one way is set up; this is possible only for a way that can be added and needs no item that has no way in and is not at hand.

Items (id | kind | name | at hand):
${itemLines.join("\n")}

Ways (id | into | needs | set up | slow | can be added | what it is):
${wayLines.join("\n")}

Questions:
${questions}

${format}
`;

  const dir = new URL(`./${name}/`, import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL("key.json", dir), JSON.stringify(key, null, 2) + "\n");
  writeFileSync(new URL("prompt-graph.txt", dir), graph);
  writeFileSync(new URL("prompt-text.txt", dir), text);
  console.log(`${name}: ${itemLines.length} items, ${wayLines.length} ways, text prompt ${text.length} characters`);
  console.log(`  ${Object.entries(key).map(([id, v]) => `${id}=${v === "unknown" ? v : v.join(",") || "(none)"}`).join("  ")}`);

  if (name === "large") {
    // the same graph as a Relate file, for the MCP server
    writeFileSync(new URL("graph.json", dir), JSON.stringify(dump(run)));
    const root = fileURLToPath(new URL("..", import.meta.url));
    const built = spawnSync(process.execPath, ["scripts/build-rl.js", "eval/large/graph.json", "eval/large/graph.rl"], { cwd: root, encoding: "utf8" });
    if (built.status !== 0) {
      console.error(`  eval/large/graph.rl was not built: ${(built.stderr || built.stdout).trim().split("\n").at(-1)}`);
      process.exitCode = 1;
    } else console.log(`  ${built.stdout.trim().split("\n").at(-1)}`);
  }
}
