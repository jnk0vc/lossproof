import { test } from "node:test";
import assert from "node:assert/strict";
import { openMemory } from "../src/engine/wasm-node.js";
import { init, dump, restore, counts, defaultHeld } from "../src/core/store.js";
import { syncCatalog } from "../src/core/setup.js";
import { assess, oneShotStatement, whyStatement, recoveryStatement, suggestStatement } from "../src/core/cascade.js";
import { questionsFor, scenario } from "../src/core/whatif.js";
import { checkDump } from "../src/core/schema.js";
import { Q } from "../src/core/queries.js";
import { exportDump, assumedLine, AGENT_GUIDE, buildDemo, writeGuide } from "../src/core/portable.js";
import { demo } from "../src/data/demo.js";

const services = demo.services;
const run = openMemory().run;
init(run);
syncCatalog(run, { services });
const questions = questionsFor(services);
const ids = new Set(questions.map((q) => q.id));
// Fails loudly if the catalog questions change and these no longer apply.
for (const id of ["google.step", "slack.step", "inbox", "passwords"]) assert.ok(ids.has(id), id);

const answerSets = [
  { name: "none", answers: {}, skipped: [] },
  {
    name: "demo-like",
    answers: { "google.step": "app", "github.step": "key", "slack.step": "google", inbox: "gmail", passwords: "onepassword" },
    skipped: [],
  },
  { name: "notebook", answers: { passwords: "notebook", "google.step": "key", "microsoft.step": "sms" }, skipped: [] },
  { name: "skipped", answers: { passwords: "notebook", inbox: "outlook", "slack.step": "sms" }, skipped: ["passwords", "inbox"] },
];
const losses = [[], ["phone"], ["phone", "computer"]];

const statusOf = (/** @type {ReturnType<typeof assess>} */ r) =>
  Object.fromEntries(r.items.filter((i) => i.kind === "account").map((i) => [i.id, i.status]));

test("exportDump does not change the database", () => {
  const before = dump(run);
  exportDump(run, { services, answers: answerSets[2].answers });
  assert.deepEqual(dump(run), before);
});

test("the exported graph gives the same accounts without scenario parameters", () => {
  for (const { name, answers, skipped } of answerSets) {
    const given = Object.fromEntries(Object.entries(answers).filter(([id]) => !skipped.includes(id)));
    const sc = scenario({ questions, answers: given });
    const other = openMemory().run;
    restore(other, exportDump(run, { services, answers, skipped }));
    for (const lost of losses) {
      const want = assess(run, {
        held: [...new Set([...defaultHeld(run), ...sc.have])].filter((id) => !lost.includes(id)),
        extra: sc.extra,
        off: sc.off,
      });
      const got = assess(other, { held: defaultHeld(other).filter((id) => !lost.includes(id)) });
      assert.deepEqual(statusOf(got), statusOf(want), `${name}, lost ${lost.join("+") || "nothing"}`);
    }
  }
});

test("Meta carries the export time, the unanswered questions and the guide", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const { answers, skipped } = answerSets[3];
  const d = exportDump(run, { services, answers, skipped, now });
  const meta = d.nodes.find((n) => n.labels.includes("Meta"));
  assert.equal(meta.props.exported, now.toISOString());
  const unanswered = questions.filter((q) => answers[q.id] === undefined || skipped.includes(q.id));
  assert.ok(unanswered.length > 0);
  assert.deepEqual(meta.props.assumed, unanswered.map(assumedLine).sort());
  for (const q of unanswered) {
    const line = meta.props.assumed.find((a) => a.startsWith(q.text));
    assert.ok(line?.endsWith(q.options.find((o) => o.id === q.default).label), `${q.id}: ${line}`);
  }
  assert.ok(AGENT_GUIDE.includes("$fresh = false when something is lost"));
  assert.equal(meta.props.guide, AGENT_GUIDE);
  assert.ok(AGENT_GUIDE.includes(Q.cascadeOneShot));
  assert.ok(AGENT_GUIDE.includes(Q.roots));
  assert.ok(AGENT_GUIDE.length <= 12000, `guide is ${AGENT_GUIDE.length} characters`);
  // Every question answered: an empty list survives the restore.
  const all = Object.fromEntries(questions.map((q) => [q.id, q.default]));
  const other = openMemory().run;
  restore(other, exportDump(run, { services, answers: all }));
  assert.deepEqual(other("MATCH (m:Meta) RETURN m.assumed AS a, m.guide AS g").rows[0], { a: [], g: AGENT_GUIDE });
});

test("what the person said they have is held and turned on in the export, and listed in Meta.said", () => {
  const answers = { "google.step": "sms", "github.step": "app" };
  const have = [
    { add: ["seckey"], ways: ["google/password-seckey", "github/password-seckey", "github/reset-seckey"], said: "you have added a security key" },
    { add: ["1password.kit"], ways: [], said: "you have kept your 1Password Emergency Kit" },
  ];
  const d = exportDump(run, { services, answers, have });
  const node = (/** @type {string} */ id) => d.nodes.find((n) => n.props.id === id);
  const meta = d.nodes.find((n) => n.labels.includes("Meta"));
  assert.deepEqual(meta.props.said, ["you have added a security key", "you have kept your 1Password Emergency Kit"]);
  assert.ok(AGENT_GUIDE.includes("(:Meta).said lists what the person said they have set up or kept."));
  assert.equal(node("seckey").props.have, true);
  assert.equal(node("1password.kit").props.have, true);
  // turned on over the answers, which turn these off
  for (const id of have[0].ways) assert.equal(node(id).props.on, true, id);
  assert.equal(node("google/password-authapp").props.on, false);
  // the same accounts as the scene with them, with no parameters
  const sc = scenario({ questions, answers });
  const ways = have.flatMap((h) => h.ways);
  const other = openMemory().run;
  restore(other, d);
  for (const lost of losses) {
    const want = assess(run, {
      held: [...new Set([...defaultHeld(run), ...sc.have, ...have.flatMap((h) => h.add)])].filter((id) => !lost.includes(id)),
      extra: [...sc.extra, ...ways],
      off: sc.off.filter((w) => !ways.includes(w)),
    });
    const got = assess(other, { held: defaultHeld(other).filter((id) => !lost.includes(id)) });
    assert.deepEqual(statusOf(got), statusOf(want), lost.join("+") || "nothing");
  }
  // nothing said: an empty list
  const none = exportDump(run, { services, answers });
  assert.deepEqual(none.nodes.find((n) => n.labels.includes("Meta")).props.said, []);
});

test("the guide asks four questions, each with the statement its helper gives", () => {
  const held = ["phone"];
  const statements = [
    oneShotStatement({ held, steps: 1 }).statement,
    whyStatement({ id: "bank", held, steps: 1 }).statement,
    recoveryStatement({ held, steps: 1 }).statement,
    suggestStatement({ held, steps: 1 }).statement,
  ];
  const questions = ["1. What do I lose?", "2. Why", "3. What comes back if I wait, and in what order?", "4. What one thing should I set up today?"];
  let at = 0;
  questions.forEach((q, k) => {
    const found = AGENT_GUIDE.indexOf(`${q}`, at);
    assert.ok(found >= at, q);
    // the statement follows its question, verbatim
    assert.equal(AGENT_GUIDE.indexOf(statements[k], found), AGENT_GUIDE.indexOf("\n", found) + 1, q);
    at = found + statements[k].length;
  });
  assert.ok(AGENT_GUIDE.includes("say so instead of guessing"));
  for (const p of ["$held", "$steps", "$extra", "$off", "$fresh", "$allowSlow", "$id", "$limit"]) assert.ok(AGENT_GUIDE.includes(p), p);
  // every parameter a statement uses is named in the guide
  for (const s of statements) for (const p of s.match(/\$\w+/g)) assert.ok(AGENT_GUIDE.includes(`${p} =`) || AGENT_GUIDE.includes(`${p},`), p);
});

test("the demo build writes the guide and the time on Meta", () => {
  const demoRun = openMemory().run;
  const now = new Date("2026-12-01T00:00:00Z");
  buildDemo(demoRun, { now });
  assert.deepEqual(demoRun("MATCH (m:Meta) RETURN m.guide AS guide, m.exported AS exported").rows, [
    { guide: AGENT_GUIDE, exported: now.toISOString() },
  ]);
  assert.deepEqual([...demo.scenes.all].sort(), defaultHeld(demoRun));
  assert.throws(() => writeGuide(openMemory().run), /init/);
});

test("exportDump needs an initialized database", () => {
  assert.throws(() => exportDump(openMemory().run, { services }), /init/);
});

/** A small valid dump to break one thing at a time. */
const good = () => exportDump(run, { services });
const nodeIndex = (/** @type {any} */ d, /** @type {string} */ label) => d.nodes.findIndex((n) => n.labels.includes(label));

test("checkDump accepts what dump and exportDump write", () => {
  assert.doesNotThrow(() => checkDump(dump(run)));
  assert.doesNotThrow(() => checkDump(good()));
});

test("checkDump says where a dump is wrong", () => {
  /** @type {[string, (d: any) => void, RegExp][]} */
  const cases = [
    ["unknown label", (d) => { d.nodes[3].labels = ["Item", "X"]; }, /Dump node 3: unknown labels/],
    ["unknown rel type", (d) => { d.rels[5].type = "OWNS"; }, /Dump rel 5: unknown type "OWNS"/],
    ["duplicate eid", (d) => { d.nodes[4].eid = d.nodes[2].eid; }, /Dump node 4: duplicate eid/],
    ["missing s", (d) => { d.rels[1].s = "nope"; }, /Dump rel 1: no node with eid "nope"/],
    ["missing t", (d) => { d.rels[2].t = "nope"; }, /Dump rel 2: no node with eid "nope"/],
    ["_eid key", (d) => { d.nodes[6].props._eid = "x"; }, /Dump node 6: bad property name "_eid"/],
    ["nested object", (d) => { d.nodes[7].props.extra = { a: 1 }; }, /Dump node 7: bad value for property "extra"/],
    ["nested array", (d) => { d.rels[0].props.x = [[1]]; }, /Dump rel 0: bad value for property "x"/],
    ["no Meta", (d) => { d.nodes.splice(nodeIndex(d, "Meta"), 1); }, /exactly one Meta node \(found 0\)/],
    ["other schema", (d) => { d.nodes[nodeIndex(d, "Meta")].props.schema = 99; }, /another version/],
  ];
  for (const [name, breakIt, message] of cases) {
    const d = good();
    breakIt(d);
    assert.throws(() => checkDump(d), message, name);
  }
});

test("restore writes nothing from a bad dump", () => {
  const d = good();
  d.nodes[nodeIndex(d, "Meta")].props.app = "other";
  const other = openMemory().run;
  assert.throws(() => restore(other, d), /another version/);
  assert.deepEqual(counts(other), { nodes: 0, rels: 0 });
});
