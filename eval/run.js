// Asks one model the ten questions, with the graph or with the same facts as text, and saves its answers.
//   node eval/run.js <small|large> <model> <graph|text> [label]      e.g. node eval/run.js large haiku graph 1
// Needs the Claude Code CLI (`claude`, signed in). "graph" also needs the relate CLI (RELATE_BIN or ~/.local/bin/relate).
// The model gets no built-in tools. With "graph" it gets only the read-only MCP server on a copy of the set's
// graph; with "text" it gets nothing. It runs in an empty folder, so no project instructions reach it.
// Output: eval/results/<set>-<model>-<arm>[-label].json (the answers) and .log.json (the full reply, turns and cost).
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const [set, model, arm, label] = process.argv.slice(2);
if (!["small", "large"].includes(set) || !model || !["graph", "text"].includes(arm)) {
  console.error("Usage: node eval/run.js <small|large> <model> <graph|text> [label]");
  process.exit(2);
}

const here = fileURLToPath(new URL(".", import.meta.url));
const prompt = readFileSync(join(here, set, `prompt-${arm}.txt`), "utf8");
const graph = set === "small" ? join(here, "..", "demo", "demo.rl") : join(here, "large", "graph.rl");
const work = mkdtempSync(join(tmpdir(), "lossproof-eval-"));
const servers = {};
if (arm === "graph") {
  const db = join(work, "demo.rl");
  copyFileSync(graph, db);
  servers.lossproof = {
    command: process.env.RELATE_BIN ?? join(homedir(), ".local/bin/relate"),
    args: ["serve", "--database", db, "--mcp", "stdio", "--read-only"],
  };
}
const config = join(work, "mcp.json");
writeFileSync(config, JSON.stringify({ mcpServers: servers }));

const args = [
  "-p", prompt,
  "--model", model,
  "--tools", "",
  "--strict-mcp-config", "--mcp-config", config,
  "--setting-sources", "project",
  "--output-format", "json",
];
if (arm === "graph") args.push("--allowedTools", "mcp__lossproof__read_cypher", "mcp__lossproof__get_schema");

const run = spawnSync("claude", args, { cwd: work, encoding: "utf8", timeout: 600000, maxBuffer: 64 * 1024 * 1024 });
if (run.error || run.status !== 0) {
  let why = run.error?.message ?? (run.stdout || run.stderr).slice(0, 400);
  try {
    why = JSON.parse(run.stdout).result ?? why; // e.g. not signed in
  } catch {
    // not JSON: keep the raw text
  }
  console.error(`claude did not finish: ${why}`);
  process.exit(1);
}

let reply;
try {
  reply = JSON.parse(run.stdout);
} catch {
  console.error(`Unexpected output from claude: ${run.stdout.slice(0, 400)}`);
  process.exit(1);
}
const said = String(reply.result ?? "");
// The answer is the last {...} in the reply (a model may wrap it in a code fence or add a line before it).
const from = said.lastIndexOf('{"q1"');
const to = said.lastIndexOf("}");
let answers = null;
try {
  answers = JSON.parse(said.slice(from >= 0 ? from : said.indexOf("{"), to + 1));
} catch {
  // left null: the run is saved and scored as ten wrong answers
}

const out = join(here, "results");
mkdirSync(out, { recursive: true });
const name = [set, model, arm, label].filter(Boolean).join("-");
writeFileSync(join(out, `${name}.json`), JSON.stringify(answers ?? {}, null, 2) + "\n");
writeFileSync(join(out, `${name}.log.json`), JSON.stringify({
  model, arm, turns: reply.num_turns ?? null, cost_usd: reply.total_cost_usd ?? null, ms: reply.duration_ms ?? null, reply: said,
}, null, 2) + "\n");
console.log(`${name}: ${answers ? "answers saved" : "no JSON answer found in the reply"} (${reply.num_turns ?? "?"} turns)`);
