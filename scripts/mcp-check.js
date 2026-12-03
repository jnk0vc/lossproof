// Open a copy of demo/demo.rl with `relate serve --read-only` over MCP (stdio)
// and check that an agent gets the same answers as the local engine.
//   node scripts/mcp-check.js [file.rl]     RELATE_BIN overrides the relate binary
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Q } from "../src/core/queries.js";
import {
  oneShotStatement, cascade, why, whyStatement, recoveryStatement, suggestStatement,
} from "../src/core/cascade.js";
import { AGENT_GUIDE } from "../src/core/portable.js";
import { counts, listItems, listWays, listRoots } from "../src/core/store.js";
import { syncCatalog, applyChoices } from "../src/core/setup.js";
import { demo } from "../src/data/demo.js";
import { openMemory } from "../src/engine/wasm-node.js";

const bin = process.env.RELATE_BIN ?? join(homedir(), ".local/bin/relate");
const source = process.argv[2] ?? "demo/demo.rl";
if (!existsSync(bin)) {
  console.log(`NG  relate CLI not found at ${bin}. Install it or set RELATE_BIN.`);
  process.exit(1);
}
if (!existsSync(source)) {
  console.log(`NG  ${source} not found. Run "npm run demo:build" first.`);
  process.exit(1);
}

// Local answers from the demo person in a WASM memory DB.
const local = openMemory().run;
syncCatalog(local, { services: demo.services });
applyChoices(local, { on: demo.on });
const held = demo.scenes.travelNoDevices;
const items = listItems(local);
const steps = items.length;
const kindOf = new Map(items.map((i) => [i.id, i.kind]));
// Backups the person has not prepared (codes, keys, kits), and the off ways that need them.
const backups = listRoots(local).filter((r) => !r.have && kindOf.get(r.id) === "object").map((r) => r.id);
const backupWays = listWays(local)
  .filter((w) => !w.on && w.needs.some((n) => backups.includes(n)))
  .map((w) => w.id);
const withBackups = [...held, ...backups];

// Serve a copy so the original file is never touched.
mkdirSync("out", { recursive: true });
const store = "out/mcp-check.rl";
rmSync(store, { force: true, recursive: true });
copyFileSync(source, store);

const child = spawn(bin, ["serve", "--database", store, "--mcp", "stdio", "--read-only"], {
  stdio: ["pipe", "pipe", "pipe"],
});
let stderr = "";
child.stderr.on("data", (d) => (stderr += d));
child.on("error", (e) => {
  console.log(`NG  could not start relate: ${e.message}`);
  process.exit(1);
});

/** @type {Map<number, (msg: any) => void>} */
const waiting = new Map();
let buffer = "";
child.stdout.on("data", (d) => {
  buffer += d;
  let at;
  while ((at = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, at).trim();
    buffer = buffer.slice(at + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      continue;
    }
    waiting.get(msg.id)?.(msg);
    waiting.delete(msg.id);
  }
});

let nextId = 1;
/** @param {string} method @param {object} params @returns {Promise<any>} */
const send = (method, params) =>
  new Promise((ok, fail) => {
    const id = nextId++;
    const timer = setTimeout(() => fail(new Error(`${method} timed out\n${stderr.slice(-400)}`)), 20000);
    waiting.set(id, (msg) => {
      clearTimeout(timer);
      if (msg.error) fail(new Error(`${method}: ${JSON.stringify(msg.error)}`));
      else ok(msg.result);
    });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });

let failed = 0;
const report = (label, pass, note = "") => {
  if (!pass) failed += 1;
  console.log(`${pass ? "OK " : "NG "} ${label}${note ? "  " + note : ""}`);
};
/** @param {string} name @param {object} args */
const call = async (name, args) => {
  const res = await send("tools/call", { name, arguments: args });
  const text = res.content?.find((c) => c.type === "text")?.text ?? "";
  if (res.isError) throw new Error(`${name}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
};
const read = (statement, parameters) => call("read_cypher", parameters ? { statement, parameters } : { statement });
const sameSet = (a, b) => a.length === b.length && new Set(a).size === new Set([...a, ...b]).size;
// JSON with object keys sorted, so two engines' rows compare by value.
/** @param {unknown} v @returns {string} */
const canon = (v) =>
  Array.isArray(v)
    ? `[${v.map(canon).join(",")}]`
    : v && typeof v === "object"
      ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`
      : JSON.stringify(v ?? null);

try {
  const info = await send("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "lossproof-check", version: "0" },
  });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  report("connected", true, `${info.serverInfo?.name} ${info.serverInfo?.version}`);

  const names = (await send("tools/list", {})).tools.map((t) => t.name);
  report("tools/list has no write_cypher", !names.includes("write_cypher"), names.join(", "));
  report("tools/list has get_schema and read_cypher", names.includes("get_schema") && names.includes("read_cypher"));

  const schema = await call("get_schema", {});
  const schemaText = JSON.stringify(schema);
  report(
    "get_schema mentions Item, Way, ENTER_BY, NEEDS",
    ["Item", "Way", "ENTER_BY", "NEEDS"].every((w) => schemaText.includes(w)),
    schemaText.slice(0, 160),
  );

  const guide = (await read("MATCH (m:Meta) RETURN m.guide AS guide")).rows[0]?.guide;
  report("Meta.guide over MCP is AGENT_GUIDE", guide === AGENT_GUIDE, guide ? `${guide.length} characters` : "missing");

  const c = (await read(Q.counts)).rows[0];
  report("read_cypher counts", c.nodes > 0 && c.rels > 0, JSON.stringify(c));
  report("counts match local", c.nodes === counts(local).nodes && c.rels === counts(local).rels);

  // The last case is a "what if" from parameters only: the Google authenticator way turned off,
  // signed-in sessions left out, and every device at hand.
  const cases = [
    [false, [], [], false],
    [true, [], [], false],
    [false, backupWays, [], false],
    [true, backupWays, [], false],
    [true, [], ["google/password-authapp"], true],
  ];
  for (const [allowSlow, extra, off, fresh] of cases) {
    const hold = extra.length ? withBackups : fresh ? demo.scenes.all : held;
    const { statement, parameters } = oneShotStatement({ held: hold, extra, off, fresh, allowSlow, steps });
    const remote = (await read(statement, parameters)).rows[0].open;
    const mine = [...cascade(local, { held: hold, extra, off, fresh, allowSlow }).open.keys()];
    const accounts = remote.filter((id) => kindOf.get(id) === "account").length;
    const note = fresh ? `, off=${off.length}, fresh` : "";
    report(
      `one-shot cascade over MCP (slow=${allowSlow}, extra=${extra.length ? "backups" : "none"}${note})`,
      sameSet(remote, mine),
      `${remote.length} open, ${accounts} accounts`,
    );
  }

  // Wave by wave, the way the app does it.
  const open = new Set(held);
  const sizes = [];
  for (let k = 1; k < 100; k += 1) {
    const rows = (await read(Q.wave, { open: [...open], extra: [], off: [], fresh: false, allowSlow: true })).rows;
    if (!rows.length) break;
    sizes.push(rows.length);
    for (const r of rows) open.add(r.id);
  }
  const mine = cascade(local, { held, allowSlow: true });
  report(
    "wave queries over MCP",
    sameSet([...open], [...mine.open.keys()]) && sizes.join() === mine.waves.slice(1).map((w) => w.length).join(),
    `waves ${sizes.join(" / ")}`,
  );

  const fast = cascade(local, { held });
  const params = { id: "bank", open: [...fast.open.keys()], extra: [], off: [], fresh: false, allowSlow: false, limit: 5 };
  const remoteWhy = (await read(Q.why, params)).rows.map((r) => r.chain);
  const localWhy = why(local, { id: "bank", open: fast.open });
  report(
    "why(bank) over MCP",
    remoteWhy.length > 0 && JSON.stringify(remoteWhy) === JSON.stringify(localWhy),
    remoteWhy[0]?.map((s) => (s.way ? `(${s.text})` : s.text)).join(" -> "),
  );

  // The statements in the guide, taken from the helpers, against the local engine.
  const same = async (label, { statement, parameters }, note) => {
    const remote = (await read(statement, parameters)).rows;
    const mine = local(statement, parameters).rows;
    report(label, canon(remote) === canon(mine), note(remote));
  };
  const slowFast = cascade(local, { held, allowSlow: true });
  const closed = items.filter((i) => i.kind === "account" && !fast.open.has(i.id)).map((i) => i.id);
  const neverOpen = closed.filter((id) => !slowFast.open.has(id));
  let paths = 0;
  let whyOk = closed.length > 0;
  for (const [ids, allowSlow] of [[closed, false], [neverOpen, true]]) {
    for (const id of ids) {
      const { statement, parameters } = whyStatement({ id, held, allowSlow, steps });
      const remote = (await read(statement, parameters)).rows;
      paths += remote.length;
      if (canon(remote) !== canon(local(statement, parameters).rows)) whyOk = false;
    }
  }
  report("one-statement why over MCP", whyOk, `${closed.length} closed accounts, ${neverOpen.length} closed with waits, ${paths} paths`);
  for (const [name, scene] of [["travelNoDevices", held], ["noPhone", demo.scenes.noPhone]]) {
    await same(`recovery order over MCP (${name})`, recoveryStatement({ held: scene, steps }), (rows) =>
      rows.map((r) => `${r.step}:${r.id}`).join(" "),
    );
  }
  await same("add one thing over MCP (travelNoDevices)", suggestStatement({ held, steps }), (rows) =>
    rows.map((r) => `${r.id} ${r.now_before}->${r.now_after}`).join(", "),
  );
  await same(
    "add one thing over MCP (travelNoDevices, Google authenticator off)",
    suggestStatement({ held, off: ["google/password-authapp"], steps }),
    (rows) => `${rows.length} candidates`,
  );
} catch (e) {
  report("MCP check", false, String(/** @type {Error} */ (e).message).slice(0, 600));
} finally {
  child.stdin.end();
  setTimeout(() => child.kill(), 500);
  process.exitCode = failed ? 1 : 0;
}
