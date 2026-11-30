import { test } from "node:test";
import assert from "node:assert/strict";
import { cascade, cascadeOneShot, assess, why, rings, suggest } from "../src/core/cascade.js";
import { counts, dump, defaultHeld, listRoots } from "../src/core/store.js";
import { persona } from "./fixtures/persona.js";
import { freshPersona, reference, scenes, haveScenes, codesWays, countAccounts } from "./helpers.js";

const run = freshPersona();
const S = scenes(run);

test("persona loads 80 nodes + meta and 118 rels", () => {
  assert.deepEqual(counts(run), { nodes: 81, rels: 118 });
  assert.equal(persona.items.filter((i) => i.kind === "account").length, 24);
  assert.deepEqual(listRoots(run).map((r) => r.id), ["codes", "idcard", "laptop", "masterpw", "phone", "seckey"]);
  // codes and seckey are not prepared, so they are not held by default
  assert.deepEqual(defaultHeld(run), ["idcard", "laptop", "masterpw", "phone"]);
});

for (const [name, held] of Object.entries(S)) {
  for (const allowSlow of [false, true]) {
    for (const [xl, extra] of [["none", []], ["codes", codesWays]]) {
      test(`cascade matches reference: ${name}, slow=${allowSlow}, extra=${xl}`, () => {
        const want = reference(persona, { held, extra, allowSlow });
        const got = cascade(run, { held, extra, allowSlow });
        assert.deepEqual(
          new Map([...got.open].map(([id, o]) => [id, o.wave])),
          want,
        );
        got.waves.forEach((wave, k) => {
          for (const o of wave) assert.equal(got.open.get(o.id).wave, k);
        });
        const one = cascadeOneShot(run, { held, extra, allowSlow, steps: persona.items.length });
        assert.deepEqual(new Set(one), new Set(want.keys()));
      });
    }
  }
}

test("wave ways are usable and in rank order", () => {
  const { open } = cascade(run, { held: S.all });
  const byId = new Map(persona.ways.map((w) => [w.id, w]));
  const mail = open.get("mail");
  assert.deepEqual(mail.ways, ["mail/laptop-session", "mail/phone-app"]);
  for (const [, o] of open) {
    const ranks = o.ways.map((w) => byId.get(w).rank);
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
    for (const w of o.ways) assert.equal(byId.get(w).on, true);
  }
});

test("fixed account counts", () => {
  const n = (held, allowSlow, extra = []) => countAccounts(cascade(run, { held, allowSlow, extra }).open.keys());
  assert.equal(n(S.all, false), 24);
  assert.equal(n(S.noPhone, false), 20);
  assert.equal(n(S.noPhone, true), 22);
  assert.equal(n(S.noPhone, false, codesWays), 21);
  assert.equal(n(S.noPhone, true, codesWays), 23);
  assert.equal(n(S.noPhoneNoLaptop, false), 0);
  assert.equal(n(S.noPhoneNoLaptop, true), 10);
  assert.equal(n(S.noPhoneNoLaptop, false, codesWays), 21);
  assert.equal(n(S.noPhoneNoLaptop, true, codesWays), 23);
});

test("assess labels now / later / never", () => {
  const a = assess(run, { held: S.noPhoneNoLaptop });
  assert.deepEqual(a.accounts, { total: 24, now: 0, later: 10, never: 14 });
  const byId = new Map(a.items.map((i) => [i.id, i]));
  assert.equal(byId.get("number").status, "later");
  assert.equal(byId.get("phone").status, "never");
  assert.equal(byId.get("idcard").status, "now");
  assert.equal(byId.get("bank").status, "never");
  const b = assess(run, { held: S.noPhone, extra: codesWays });
  assert.deepEqual(b.accounts, { total: 24, now: 21, later: 2, never: 1 });
});

test("cascade does not write: dump is unchanged", () => {
  const before = JSON.stringify(dump(run));
  cascade(run, { held: S.noPhone, allowSlow: true, extra: codesWays });
  cascadeOneShot(run, { held: S.noPhoneNoLaptop });
  assess(run, { held: S.noPhoneNoLaptop });
  const { open } = cascade(run, { held: S.noPhoneNoLaptop });
  why(run, { id: "bank", open });
  rings(run, { open });
  suggest(run, { held: S.noPhoneNoLaptop });
  assert.equal(JSON.stringify(dump(run)), before);
});

test("why paths end at a root that is not held", () => {
  const { open } = cascade(run, { held: S.noPhoneNoLaptop });
  const paths = why(run, { id: "bank", open });
  assert.ok(paths.length > 0);
  const roots = new Set(defaultHeld(run));
  for (const p of paths) {
    assert.equal(p[0].id, "bank");
    const end = p.at(-1);
    assert.equal(end.way, false);
    assert.ok(roots.has(end.id), `ends at ${end.id}`);
    assert.ok(!open.has(end.id));
    assert.equal(typeof p[0].text_ja, "string");
  }
  for (let i = 1; i < paths.length; i += 1) assert.ok(paths[i].length >= paths[i - 1].length);
  assert.deepEqual(why(run, { id: "idcard", open }), []);
});

test("why respects extra and allowSlow", () => {
  const scene = { held: S.noPhoneNoLaptop, allowSlow: true };
  const { open } = cascade(run, scene);
  const paths = why(run, { id: "workchat", open, allowSlow: true });
  // workid opens later via the admin, so workchat is open and has no reason
  assert.ok(open.has("workchat"));
  assert.deepEqual(paths, []);
  const closed = why(run, { id: "bank", open, allowSlow: true });
  for (const p of closed) for (const s of p.filter((x) => x.way)) assert.ok(!s.id.includes("codes"));
});

test("rings include number <-> carrier", () => {
  const { open } = cascade(run, { held: S.noPhoneNoLaptop });
  const rs = rings(run, { open });
  const keys = rs.map((r) => [...r].sort().join(">"));
  assert.ok(keys.includes("carrier>number"), keys.join(" | "));
  assert.equal(new Set(keys).size, keys.length);
  for (const r of rs) assert.equal(new Set(r).size, r.length);
});

test("suggest ranks recovery codes first when phone and laptop are lost", () => {
  const list = suggest(run, { held: haveScenes(run).noPhoneNoLaptop });
  assert.equal(list[0].type, "item");
  assert.equal(list[0].id, "codes");
  assert.deepEqual(list[0].add, ["codes"]);
  assert.deepEqual(list[0].now, { before: 0, after: 21 });
  assert.deepEqual(list[0].later, { before: 10, after: 23 });
  assert.deepEqual(new Set(list[0].ways), new Set(codesWays));
  // seckey ways also need the closed password manager, so the key alone opens nothing
  assert.ok(!list.some((c) => c.id === "seckey"));
  // with the laptop the password manager is open, so the key helps
  const key = suggest(run, { held: haveScenes(run).noPhone }).find((c) => c.id === "seckey");
  assert.ok(key && key.now.after > key.now.before);
  assert.deepEqual(new Set(key.ways), new Set(["git/password-seckey", "mail/password-seckey"]));
  // every off way needs codes or seckey, which are not prepared, so no single way is offered
  assert.equal(list.filter((c) => c.type === "way").length, 0);
  for (const c of list) assert.ok(c.now.after > c.now.before || c.later.after > c.later.before, c.id);
});

test("suggest drops candidates that change nothing", () => {
  const list = suggest(run, { held: haveScenes(run).all });
  assert.deepEqual(list, []);
});
