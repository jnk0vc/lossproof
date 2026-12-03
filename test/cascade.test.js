import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cascade, cascadeOneShot, assess, why, rings, suggest, falls,
  whyOneShot, recovery, suggestOneShot, whyStatement, recoveryStatement, suggestStatement,
} from "../src/core/cascade.js";
import { counts, dump, defaultHeld, listRoots, listWays, listItems } from "../src/core/store.js";
import { Q } from "../src/core/queries.js";
import { buildDemo } from "../src/core/portable.js";
import { openMemory } from "../src/engine/wasm-node.js";
import { demo } from "../src/data/demo.js";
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

// --- the one-statement questions for agents ----------------------------------------------------------------

// The persona and the demo person, each with scenes over what the person has.
const demoRun = openMemory().run;
buildDemo(demoRun, { now: new Date("2026-12-01T00:00:00Z") });
// Each person with ways tried on (one way the person turned off), ways tried off, and no sessions.
const people = [
  ["persona", run, haveScenes(run), [["plain", {}], ["extra", { extra: codesWays }], ["off", { off: ["mail/phone-app"] }], ["fresh", { fresh: true }]]],
  ["demo", demoRun, demo.scenes, [["plain", {}], ["extra", { extra: ["google/password-sms"] }], ["off", { off: ["google/password-authapp"] }], ["fresh", { fresh: true }]]],
];

for (const [who, r, scenesOf, variants] of people) {
  const accountIds = listItems(r).filter((i) => i.kind === "account").map((i) => i.id);
  for (const [name, held] of Object.entries(scenesOf)) {
    for (const [vn, v] of variants) {
      test(`one-statement why equals why for every closed account: ${who}, ${name}, ${vn}`, () => {
        for (const allowSlow of [false, true]) {
          const { open } = cascade(r, { held, allowSlow, ...v });
          for (const id of accountIds.filter((a) => !open.has(a))) {
            const want = why(r, { id, open, allowSlow, ...v });
            assert.deepEqual(whyOneShot(r, { id, held, allowSlow, ...v }), want, `${id}, slow=${allowSlow}`);
          }
        }
        // an open account has no reason
        const open = [...cascade(r, { held, ...v }).open.keys()].filter((a) => accountIds.includes(a));
        if (open.length) assert.deepEqual(whyOneShot(r, { id: open[0], held, ...v }), []);
      });

      test(`recovery order agrees with assess and the slow waves: ${who}, ${name}, ${vn}`, () => {
        const got = recovery(r, { held, ...v });
        const a = assess(r, { held, ...v });
        const later = a.items.filter((i) => i.status === "later").map((i) => i.id);
        assert.deepEqual(got.map((x) => x.id).sort(), later.sort());
        const slow = cascade(r, { ...v, held: [...a.fast.open.keys()], allowSlow: true });
        const want = slow.waves.slice(1).flatMap((wave, k) => wave.map((o) => ({ id: o.id, step: k + 1, way: o.ways[0] })));
        assert.deepEqual(got.map(({ id, step, way }) => ({ id, step, way })), want);
        const ways = new Map(listWays(r).map((w) => [w.id, w]));
        for (const x of got) {
          assert.equal(x.wait, ways.get(x.way).wait ?? null, x.id);
          // step 1 opens through a slow way from what is open right away
          if (x.step === 1) assert.equal(ways.get(x.way).slow, true, x.id);
        }
      });

      test(`one-statement suggest equals suggest: ${who}, ${name}, ${vn}`, () => {
        const sorted = (/** @type {string[]} */ l) => [...l].sort();
        const norm = (/** @type {any[]} */ list) =>
          list.map((c) => ({
            type: c.type, id: c.id, add: c.add, ways: sorted(c.ways), text: c.text, now: c.now, later: c.later,
            opens: { now: sorted(c.opens.now), later: sorted(c.opens.later) },
          }));
        assert.deepEqual(norm(suggestOneShot(r, { held, ...v })), norm(suggest(r, { held, ...v })));
      });
    }
  }
}

test("the persona's one-statement answers have something to compare", () => {
  const held = haveScenes(run).noPhoneNoLaptop;
  assert.ok(whyOneShot(run, { id: "bank", held }).length > 0);
  assert.equal(recovery(run, { held }).length, 11);
  assert.equal(suggestOneShot(run, { held })[0].id, "codes");
  assert.ok(suggestOneShot(demoRun, { held: demo.scenes.travelNoDevices }).length > 0);
  assert.ok(recovery(demoRun, { held: demo.scenes.noPhone }).length > 0);
});

test("the one-statement helpers give the statement and its parameters", () => {
  const held = ["phone"];
  assert.deepEqual(whyStatement({ id: "bank", held, steps: 3 }), {
    statement: Q.whyOneShot,
    parameters: { id: "bank", held, extra: [], off: [], fresh: false, allowSlow: false, steps: 3, limit: 5 },
  });
  assert.deepEqual(recoveryStatement({ held, steps: 3 }), {
    statement: Q.recovery,
    parameters: { held, extra: [], off: [], fresh: false, steps: 3 },
  });
  assert.deepEqual(suggestStatement({ held, steps: 3 }), {
    statement: Q.suggestOneShot,
    parameters: { held, extra: [], off: [], fresh: false, steps: 3 },
  });
});

test("the one-statement questions do not write", () => {
  const before = JSON.stringify(dump(run));
  const held = haveScenes(run).noPhoneNoLaptop;
  whyOneShot(run, { id: "bank", held });
  recovery(run, { held });
  suggestOneShot(run, { held });
  assert.equal(JSON.stringify(dump(run)), before);
});

// --- falls: the order things close in ----------------------------------------------------------------------

const way = (id, of, needs, more = {}) => ({ id, of, needs, on: true, slow: false, ...more });
const CHAIN = [
  way("g.app", "google", ["phone"]),
  way("g.session", "google", ["laptop"]),
  way("g.card", "google", ["idcard"], { on: false }),
  way("inbox.g", "inbox", ["google"]),
  way("gh.mail", "github", ["inbox"]),
  way("gh.app", "github", ["phone"]),
  way("slack.mail", "slack", ["inbox"]),
  way("number.sim", "number", ["phone"]),
  way("number.shop", "number", ["idcard"], { slow: true }),
  way("bank.sms", "bank", ["number"]),
  way("vault.key", "vault", ["seckey"]),
  way("a.b", "a", ["b"]),
  way("b.a", "b", ["a"]),
];

test("falls: an item closes one step after what stopped its last way", () => {
  const at = falls(CHAIN, { open: ["idcard"], lost: ["phone", "laptop"] });
  assert.deepEqual(Object.fromEntries(at), {
    phone: { step: 0, by: null, rooted: true },
    laptop: { step: 0, by: null, rooted: true },
    seckey: { step: 0, by: null, rooted: false }, // never there
    google: { step: 1, by: "laptop", rooted: true }, // both ways stop at once: the first by name
    number: { step: 1, by: "phone", rooted: true }, // the carrier shop is slow, so it does not keep it open
    vault: { step: 1, by: "seckey", rooted: false },
    inbox: { step: 2, by: "google", rooted: true },
    bank: { step: 2, by: "number", rooted: true },
    github: { step: 3, by: "inbox", rooted: true }, // the app went with the phone, the mail held until the inbox went
    slack: { step: 3, by: "inbox", rooted: true },
    // a and b only need each other: no entry
  });
});

test("falls: what is still open has no entry, and a way turned on or off counts", () => {
  // the laptop is at hand: Google stays open through it, and so does all that hangs on Google
  const open = ["idcard", "laptop", "google", "inbox", "github", "slack"];
  assert.deepEqual([...falls(CHAIN, { open, lost: ["phone"] }).keys()].sort(), ["bank", "number", "phone", "seckey", "vault"]);
  // the session turned off: asked with what is then open
  const at = falls(CHAIN, { open: ["idcard", "laptop"], lost: ["phone"], off: ["g.session"] });
  assert.deepEqual(at.get("google"), { step: 1, by: "phone", rooted: true });
  // the way through the id card turned on keeps Google open, so it is not asked about; with the card lost too it closes
  const both = falls(CHAIN, { open: [], lost: ["phone", "laptop", "idcard"], extra: ["g.card"] });
  assert.equal(both.get("google").step, 1);
});

test("falls on the persona: each item closes right after its last way stops, never sooner", () => {
  for (const [name, held] of Object.entries(S)) {
    const lost = S.all.filter((id) => !held.includes(id));
    if (!lost.length) continue;
    const { open } = cascade(run, { held });
    const at = falls(persona.ways, { open, lost });
    for (const [id, f] of at) {
      assert.ok(!open.has(id), `${name}: ${id} is open`);
      if (f.step === 0) continue;
      const mine = persona.ways.filter((w) => w.of === id && w.on && !w.slow);
      const stopAt = (w) => Math.min(...w.needs.filter((n) => at.has(n)).map((n) => at.get(n).step));
      assert.equal(Math.max(...mine.map(stopAt)) + 1, f.step, `${name}: ${id}`);
      assert.ok(at.get(f.by).step < f.step, `${name}: ${id} by ${f.by}`);
    }
    // everything closed that leads back to something lost is there
    for (const it of persona.items) {
      if (!open.has(it.id) && !at.has(it.id)) {
        const ring = persona.ways.filter((w) => w.of === it.id && w.on && !w.slow);
        assert.ok(ring.length > 0, `${name}: ${it.id} has no entry`);
      }
    }
  }
});
