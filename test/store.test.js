import { test } from "node:test";
import assert from "node:assert/strict";
import { openMemory } from "../src/engine/wasm-node.js";
import {
  init, counts, dump, restore, putItem, putWay, setWayOn, removeWay, removeItem, listWays, listItems, defaultHeld,
} from "../src/core/store.js";
import { cascade } from "../src/core/cascade.js";
import { freshPersona, scenes, countAccounts, codesWays } from "./helpers.js";

const opened = (run, held, opts = {}) => new Set(cascade(run, { held, ...opts }).open.keys());

test("meta node is stored once", () => {
  const run = freshPersona();
  init(run);
  const r = run("MATCH (m:Meta) RETURN count(m) AS n, head(collect(m.app)) AS app, head(collect(m.schema)) AS v").rows[0];
  assert.deepEqual(r, { n: 1, app: "lossproof", v: 1 });
});

test("unique constraints reject duplicate ids", () => {
  const run = freshPersona();
  assert.throws(() => run("CREATE (:Item {id: 'phone'})"));
  assert.throws(() => run("CREATE (:Way {id: 'mail/phone-app'})"));
});

test("no scene state is stored on nodes", () => {
  const run = freshPersona();
  const r = run(
    "MATCH (n) WHERE n.open IS NOT NULL OR n.wave IS NOT NULL OR n.via IS NOT NULL OR n.held IS NOT NULL RETURN count(n) AS n",
  ).rows[0];
  assert.equal(r.n, 0);
});

test("dump -> restore into an empty DB keeps counts and cascade", () => {
  const run = freshPersona();
  const d = dump(run);
  const other = openMemory().run;
  restore(other, d);
  assert.deepEqual(counts(other), counts(run));
  assert.deepEqual(listItems(other), listItems(run));
  assert.deepEqual(listWays(other), listWays(run));
  const S = scenes(run);
  for (const held of Object.values(S)) {
    for (const allowSlow of [false, true]) {
      assert.deepEqual(opened(other, held, { allowSlow }), opened(run, held, { allowSlow }));
    }
  }
  assert.throws(() => run("CREATE (:Item {id: 'phone'})"));
  assert.throws(() => other("CREATE (:Item {id: 'phone'})"), "constraints restored");
  assert.throws(() => restore(other, d), /empty/);
});

test("setWayOn changes the cascade", () => {
  const run = freshPersona();
  const S = scenes(run);
  assert.equal(countAccounts(opened(run, S.noPhoneNoLaptop)), 0);
  for (const id of codesWays) setWayOn(run, id, true);
  assert.equal(countAccounts(opened(run, S.noPhoneNoLaptop)), 21);
  setWayOn(run, "pwm/password-codes", false);
  assert.equal(countAccounts(opened(run, S.noPhoneNoLaptop)), 0);
  assert.throws(() => setWayOn(run, "nope/none", true), /Unknown way/);
});

test("putWay creates and rewires a way", () => {
  const run = freshPersona();
  const S = scenes(run);
  // A new fast way into the password manager using the photo ID
  putWay(run, { id: "pwm/test-idcard", of: "pwm", label: "Test", label_ja: "テスト", on: true, slow: false, rank: 9, source: null, needs: ["idcard"] });
  const a = opened(run, S.noPhoneNoLaptop);
  assert.ok(a.has("pwm") && a.has("video") && a.has("power"));
  // Rewire it to need the phone: pwm closes again
  putWay(run, { id: "pwm/test-idcard", of: "pwm", label: "Test", label_ja: "テスト", on: true, slow: false, rank: 9, source: null, needs: ["phone"] });
  assert.ok(!opened(run, S.noPhoneNoLaptop).has("pwm"));
  const w = listWays(run).find((x) => x.id === "pwm/test-idcard");
  assert.deepEqual(w.needs, ["phone"]);
  assert.equal(w.of, "pwm");
  assert.equal(counts(run).rels, 120);
  assert.throws(() => putWay(run, { id: "pwm/bad", of: "pwm", needs: ["ghost"] }), /Unknown item/);
});

test("putWay can move a way to another item", () => {
  const run = freshPersona();
  const S = scenes(run);
  putWay(run, { id: "video/password", of: "power", label: "Password", label_ja: "パスワード", on: true, slow: false, rank: 1, source: null, needs: ["pwm"] });
  const ws = listWays(run).filter((x) => x.id === "video/password");
  assert.equal(ws.length, 1);
  assert.equal(ws[0].of, "power");
  assert.ok(!opened(run, S.all).has("video"));
});

test("putItem adds and relabels an item", () => {
  const run = freshPersona();
  putItem(run, { id: "tablet", kind: "device", name: "Tablet", name_ja: "タブレット" });
  assert.ok(defaultHeld(run).includes("tablet"));
  putItem(run, { id: "tablet", kind: "object", name: "Tablet", name_ja: "タブレット" });
  const r = run("MATCH (i:Item {id: 'tablet'}) RETURN labels(i) AS l, i.kind AS kind").rows[0];
  assert.deepEqual(new Set(r.l), new Set(["Item", "Object"]));
  assert.equal(r.kind, "object");
  assert.throws(() => putItem(run, { id: "x", kind: "thing" }), /Unknown item kind/);
});

test("removeItem removes the ways into it and the ways that need it", () => {
  const run = freshPersona();
  const S = scenes(run);
  const before = counts(run);
  removeItem(run, "codes");
  // 1 item + 4 ways that need codes; 4 NEEDS + 4 ENTER_BY + 4 other NEEDS (masterpw, pwm x3)
  assert.deepEqual(counts(run), { nodes: before.nodes - 5, rels: before.rels - 12 });
  const held = S.noPhoneNoLaptop.filter((x) => x !== "codes");
  assert.equal(countAccounts(opened(run, held, { extra: codesWays })), 0);
  removeItem(run, "number");
  assert.ok(!listWays(run).some((w) => w.of === "number" || w.needs.includes("number")));
  assert.ok(opened(run, S.all.filter((x) => x !== "codes")).has("mail"));
  assert.ok(!opened(run, S.all.filter((x) => x !== "codes")).has("flea"));
});

test("removeWay changes the cascade", () => {
  const run = freshPersona();
  const S = scenes(run);
  removeWay(run, "workchat/work-id-login");
  assert.ok(!opened(run, S.all).has("workchat"));
  assert.equal(countAccounts(opened(run, S.all)), 23);
});
