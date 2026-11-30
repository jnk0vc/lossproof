import { test } from "node:test";
import assert from "node:assert/strict";
import { openMemory } from "../src/engine/wasm-node.js";
import { listWays, dump } from "../src/core/store.js";
import { syncCatalog, applyChoices, catalogData } from "../src/core/setup.js";
import { cascade, cascadeOneShot, assess, why, rings } from "../src/core/cascade.js";
import { questionsFor, explore, depths, waysOf } from "../src/core/whatif.js";
import { demo } from "../src/data/demo.js";

// The demo person's services at catalog defaults (answers decide the rest).
const plain = openMemory().run;
syncCatalog(plain, { services: demo.services });
// The demo person with their own choices.
const person = openMemory().run;
syncCatalog(person, { services: demo.services });
applyChoices(person, { on: demo.on });

const S = demo.scenes;
const data = catalogData(demo.services);
data.ways = data.ways.map((w) => (w.id in demo.on ? { ...w, on: demo.on[w.id] } : w));

/** Query-free cascade with off and fresh. */
function reference({ held, extra = [], off = [], fresh = false, allowSlow = false }) {
  const open = new Set(held);
  for (;;) {
    const add = data.items
      .filter((it) => !open.has(it.id))
      .filter((it) =>
        data.ways.some(
          (w) =>
            w.of === it.id &&
            (w.on || extra.includes(w.id)) &&
            !off.includes(w.id) &&
            (allowSlow || !w.slow) &&
            !(fresh && w.basis === "session") &&
            w.needs.every((n) => open.has(n)),
        ),
      );
    if (!add.length) return open;
    for (const it of add) open.add(it.id);
  }
}

test("every catalog way keeps its basis in the graph", () => {
  const ways = listWays(person);
  assert.ok(ways.length > 0);
  for (const w of ways) assert.ok(["official", "session", "typical"].includes(w.basis), w.id);
});

test("off and fresh: waves and one statement match the reference", () => {
  const off = ["google/password-authapp", "authapp/on-phone", "slack/email-code"];
  const extra = ["google/password-seckey", "slack/email-code"];
  for (const held of [S.all, S.noPhone, [...S.travelNoDevices, "seckey"]]) {
    for (const allowSlow of [false, true]) {
      for (const scene of [{ off }, { fresh: true }, { extra, off, fresh: true }]) {
        const want = reference({ held, allowSlow, ...scene });
        const got = cascade(person, { held, allowSlow, ...scene });
        assert.deepEqual(new Set(got.open.keys()), want);
        const one = cascadeOneShot(person, { held, allowSlow, ...scene });
        assert.deepEqual(new Set(one), want);
      }
    }
  }
});

test("a way in off is not used, even when it is also in extra", () => {
  const off = ["google/on-phone", "google/on-computer", "google/password-authapp"];
  const { open } = cascade(person, { held: S.all, extra: ["google/password-authapp"], off });
  assert.ok(!open.has("google"));
  for (const [, o] of open) for (const w of o.ways) assert.ok(!off.includes(w), w);
  const base = cascade(person, { held: S.all });
  assert.deepEqual(base.open.get("google").ways, ["google/on-phone", "google/on-computer"]);
  // with only the authenticator way left, google opens a wave later through it
  const only = cascade(person, { held: S.all, off: off.slice(0, 2) });
  assert.deepEqual(only.open.get("google"), { wave: 2, ways: ["google/password-authapp"] });
});

test("fresh leaves out ways that rely on being signed in already", () => {
  const session = new Set(listWays(person).filter((w) => w.basis === "session").map((w) => w.id));
  const { open } = cascade(person, { held: S.all, fresh: true });
  for (const [, o] of open) for (const w of o.ways) assert.ok(!session.has(w), w);
  // slack only has sessions besides the email code, so it waits for the inbox
  assert.deepEqual(open.get("slack").ways, ["slack/email-code"]);
  const a = assess(person, { held: S.all, fresh: true });
  assert.ok(a.accounts.now <= assess(person, { held: S.all }).accounts.now);
});

test("why and rings take off and fresh and stay read-only", () => {
  const before = JSON.stringify(dump(person));
  const scene = { held: S.all, off: ["authapp/on-phone"], fresh: true };
  const { open } = cascade(person, scene);
  const paths = why(person, { id: "google", open, off: scene.off, fresh: true });
  assert.ok(paths.length > 0);
  for (const p of paths) for (const s of p.filter((x) => x.way)) assert.ok(!["authapp/on-phone", "google/on-phone"].includes(s.id), s.id);
  rings(person, { open, off: scene.off, fresh: true });
  explore(plain, { services: demo.services, held: S.travelNoDevices, cap: 8 });
  assert.equal(JSON.stringify(dump(person)), before);
});

const byId = (/** @type {{ id: string, status: string }[]} */ list) => Object.fromEntries(list.map((a) => [a.id, a.status]));

test("explore with the phone and computer at hand: no question changes anything", () => {
  const r = explore(plain, { services: demo.services, held: S.all });
  assert.equal(r.next, null);
  assert.deepEqual(r.enumerated, []);
  assert.deepEqual(r.never, { min: 0, max: 0 });
  for (const a of r.accounts) assert.equal(a.status, "now", a.id);
});

test("explore without devices and no answers: the never count has a range; 1Password never opens", () => {
  const r = explore(plain, { services: demo.services, held: S.travelNoDevices });
  assert.ok(r.never.min < r.never.max, JSON.stringify(r.never));
  assert.equal(byId(r.accounts)["1password"], "never");
  assert.deepEqual(r.accounts.find((a) => a.id === "1password").statuses, ["never"]);
  assert.ok(r.accounts.some((a) => a.status === "depends"));
  assert.equal(r.impact["1password.step"], 0); // every answer still needs the kit or a device
  assert.ok(r.next && r.impact[r.next] === Math.max(...Object.values(r.impact)));
  assert.ok(r.enumerated.length > 0);
});

test("explore with the demo person's answers: one outcome, the travel scene of demo:verify", () => {
  const answers = Object.fromEntries(questionsFor(demo.services).map((q) => [q.id, q.default]));
  Object.assign(answers, {
    "google.step": "app", "google.sync": "yes", inbox: "gmail", passwords: "onepassword", "github.step": "app",
  });
  const r = explore(plain, { services: demo.services, held: S.travelNoDevices, answers });
  assert.deepEqual(r.never, { min: 5, max: 5 });
  assert.equal(r.combinations, 1);
  assert.equal(r.next, null);
  assert.deepEqual(byId(r.accounts), {
    "1password": "never", github: "never", google: "never", microsoft: "never", slack: "never",
    apple: "later", bank: "later",
  });
  // the same as assessing the demo person's own graph
  const a = assess(person, { held: S.travelNoDevices });
  assert.deepEqual(byId(r.accounts), byId(a.items.filter((i) => i.kind === "account")));
  // skipping a question makes it open again, but it is never offered as the next one
  const s = explore(plain, { services: demo.services, held: S.travelNoDevices, answers, skipped: ["google.step"] });
  assert.ok(s.never.min < s.never.max);
  assert.notEqual(s.next, "google.step");
});

test("a smaller cap enumerates fewer questions and assesses fewer combinations", () => {
  const big = explore(plain, { services: demo.services, held: S.travelNoDevices });
  const small = explore(plain, { services: demo.services, held: S.travelNoDevices, cap: 6 });
  assert.ok(small.enumerated.length < big.enumerated.length);
  assert.ok(small.leftOut.length > 0);
  assert.ok(small.queries < big.queries);
  // screening tries each other answer once; enumeration adds at most cap combinations
  const screening = 1 + questionsFor(demo.services).reduce((n, q) => n + q.options.length - 1, 0);
  assert.ok(small.combinations <= screening + 6, `${small.combinations}`);
  assert.ok(big.combinations <= screening + 200, `${big.combinations}`);
});

test("depths: roots are 0, and google < inbox < slack for the demo person", () => {
  const d = depths(person, {});
  for (const id of S.all) assert.equal(d[id], 0, id);
  assert.ok(d.google < d.inbox && d.inbox < d.slack, JSON.stringify({ google: d.google, inbox: d.inbox, slack: d.slack }));
  // items that never open are one step past the deepest
  const deepest = Math.max(...Object.values(d));
  assert.equal(d["google.codes"], deepest);
});

test("waysOf lists the ways in use, in rank order, with what is missing", () => {
  const ways = waysOf(person, "google", { held: S.travelNoDevices });
  assert.deepEqual(ways.map((w) => w.id), ["google/on-phone", "google/on-computer", "google/password-authapp"]);
  const app = ways.find((w) => w.id === "google/password-authapp");
  assert.equal(app.state, "blocked");
  assert.deepEqual(app.missing.map((m) => m.id), ["authapp"]);
  assert.equal(app.missing[0].name_ja, "認証アプリ");
  const apple = waysOf(person, "apple", { held: S.travelNoDevices }).find((w) => w.id === "apple/password-sms");
  assert.equal(apple.state, "later");
  assert.equal(apple.basis, "official");
  const now = waysOf(person, "google", { held: S.all });
  assert.ok(now.every((w) => w.state === "now" && w.missing.length === 0));
  const off = waysOf(person, "google", { held: S.all, off: ["google/on-phone"], fresh: true });
  assert.deepEqual(off.map((w) => w.id), ["google/password-authapp"]);
});
