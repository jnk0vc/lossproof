import { test } from "node:test";
import assert from "node:assert/strict";
import { openMemory } from "../src/engine/wasm-node.js";
import { defaultHeld, listRoots } from "../src/core/store.js";
import { syncCatalog, applyChoices, catalogData } from "../src/core/setup.js";
import { cascade, cascadeOneShot, assess, suggest } from "../src/core/cascade.js";
import { demo } from "../src/data/demo.js";
import { reference } from "./helpers.js";

const { run } = openMemory();
syncCatalog(run, { services: demo.services });
applyChoices(run, { on: demo.on });

// The same person as plain data, for the query-free reference.
const data = catalogData(demo.services);
data.ways = data.ways.map((w) => (w.id in demo.on ? { ...w, on: demo.on[w.id] } : w));
const accounts = new Set(data.items.filter((i) => i.kind === "account").map((i) => i.id));

test("demo scenes use the graph's roots", () => {
  assert.deepEqual([...demo.scenes.all].sort(), defaultHeld(run));
  for (const held of Object.values(demo.scenes)) for (const id of held) assert.ok(demo.scenes.all.includes(id), id);
  assert.equal(catalogData(demo.services).skipped.length, 0);
});

test("suggest only counts ways the candidate can make work", () => {
  const ways = new Map(data.ways.map((w) => [w.id, w]));
  const missing = new Set(listRoots(run).filter((r) => !r.have).map((r) => r.id));
  for (const held of Object.values(demo.scenes)) {
    const list = suggest(run, { held });
    for (const c of list) {
      assert.ok(c.now.after > c.now.before || c.later.after > c.later.before, `${c.id} changes nothing`);
      for (const id of c.ways) {
        const w = ways.get(id);
        assert.equal(w.on, false, id);
        assert.equal(w.addable, true, id);
        assert.ok(w.needs.every((n) => !missing.has(n) || c.add.includes(n)), `${c.id}: ${id}`);
      }
    }
    const key = list.find((c) => c.id === "seckey");
    if (key) assert.ok(!key.ways.includes("1password/kit-seckey"));
  }
  const travel = suggest(run, { held: demo.scenes.travelNoDevices });
  assert.ok(travel.some((c) => c.id === "seckey"), "seckey is offered when away from devices");
});

for (const [name, held] of Object.entries(demo.scenes)) {
  for (const allowSlow of [false, true]) {
    test(`demo cascade matches reference: ${name}, slow=${allowSlow}`, () => {
      const want = reference(data, { held, allowSlow });
      const got = cascade(run, { held, allowSlow });
      assert.deepEqual(new Map([...got.open].map(([id, o]) => [id, o.wave])), want);
      const one = cascadeOneShot(run, { held, allowSlow });
      assert.deepEqual(new Set(one), new Set(want.keys()));
    });
  }
  test(`demo assess counts match reference: ${name}`, () => {
    const fast = reference(data, { held });
    const slow = reference(data, { held, allowSlow: true });
    const now = [...accounts].filter((id) => fast.has(id)).length;
    const later = [...accounts].filter((id) => !fast.has(id) && slow.has(id)).length;
    assert.deepEqual(assess(run, { held }).accounts, { total: accounts.size, now, later, never: accounts.size - now - later });
  });
}
