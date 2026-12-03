import { test } from "node:test";
import assert from "node:assert/strict";
import { openMemory } from "../src/engine/wasm-node.js";
import { init, loadPersona, listWays, dump, defaultHeld } from "../src/core/store.js";
import { syncCatalog, applyChoices, catalogData } from "../src/core/setup.js";
import { cascade, cascadeOneShot, assess, why, rings, suggest } from "../src/core/cascade.js";
import * as whatif from "../src/core/whatif.js";
import { questionsFor, scenario, explore, depths, waysOf, worstQuick, worst } from "../src/core/whatif.js";
import { demo } from "../src/data/demo.js";
import { DEFAULT_SERVICES } from "../web/model.js";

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
// The demo services at catalog defaults, as plain data (the same graph as `plain`).
const plainData = catalogData(demo.services);

/** Query-free cascade with off and fresh. */
function reference({ held, extra = [], off = [], fresh = false, allowSlow = false }, d = data) {
  const open = new Set(held);
  for (;;) {
    const add = d.items
      .filter((it) => !open.has(it.id))
      .filter((it) =>
        d.ways.some(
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

test("explore base: the status with every unanswered question at its default answer", () => {
  const defaults = Object.fromEntries(questionsFor(demo.services).map((q) => [q.id, q.default]));
  const base = (/** @type {{ id: string, base: string }[]} */ list) => Object.fromEntries(list.map((a) => [a.id, a.base]));
  const cases = [
    { held: S.travelNoDevices, answers: {}, skipped: [] },
    { held: S.travelNoDevices, answers: { "google.step": "app", inbox: "gmail" }, skipped: [] },
    // a skipped question is open again, so it is at its default
    { held: S.travelNoDevices, answers: { "google.step": "app" }, skipped: ["google.step"] },
    { held: S.all, answers: {}, skipped: [] },
  ];
  for (const { held, answers, skipped } of cases) {
    const open = explore(plain, { services: demo.services, held, answers, skipped });
    const kept = Object.fromEntries(Object.entries(answers).filter(([id]) => !skipped.includes(id)));
    const fixed = explore(plain, { services: demo.services, held, answers: { ...defaults, ...kept } });
    assert.equal(fixed.combinations, 1);
    assert.deepEqual(base(open.accounts), byId(fixed.accounts), JSON.stringify({ answers, skipped }));
  }
});

test("baseStatus gives explore's base without trying the other answers", () => {
  const base = (/** @type {{ id: string, base: string }[]} */ list) => Object.fromEntries(list.map((a) => [a.id, a.base]));
  const sms = "google/password-sms";
  const cases = [
    { held: S.travelNoDevices, answers: {}, skipped: [] },
    { held: S.travelNoDevices, answers: { "google.step": "app", inbox: "gmail" }, skipped: [] },
    { held: S.travelNoDevices, answers: { "google.step": "app" }, skipped: ["google.step"] },
    { held: S.all, answers: {}, skipped: [] },
    // the caller's extra wins over the answers' off, and the caller's off over everything
    { held: S.travelNoDevices, answers: { "google.step": "app" }, skipped: [], extra: [sms] },
    { held: S.travelNoDevices, answers: {}, skipped: [], extra: [sms], off: [sms] },
  ];
  for (const args of cases) {
    const want = base(explore(plain, { services: demo.services, ...args }).accounts);
    assert.deepEqual(byId(whatif.baseStatus(plain, { services: demo.services, ...args })), want, JSON.stringify(args));
  }
  // the first case is not the same as every account at "now": the test is not empty
  assert.ok(Object.values(byId(whatif.baseStatus(plain, { services: demo.services, held: S.travelNoDevices }))).includes("never"));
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

test("waysOf gives the source of official ways and none for session ways", () => {
  const sources = new Map(listWays(person).map((w) => [w.id, w]));
  let official = 0;
  let session = 0;
  for (const id of ["google", "apple", "github", "slack"]) {
    for (const w of waysOf(person, id, { held: S.travelNoDevices })) {
      assert.ok("source" in w && "source_heading" in w, w.id);
      if (w.basis === "official") {
        official += 1;
        assert.equal(typeof w.source, "string", w.id);
        assert.equal(w.source, sources.get(w.id).source);
        assert.equal(w.source_heading, sources.get(w.id).source_heading ?? null);
      }
      if (w.basis === "session") {
        session += 1;
        assert.equal(w.source, null, w.id);
        assert.equal(w.source_heading, null, w.id);
      }
    }
  }
  assert.ok(official > 0 && session > 0, `${official} official, ${session} session`);
  const sms = waysOf(person, "apple", { held: S.travelNoDevices }).find((w) => w.id === "apple/password-sms");
  assert.match(sms.source, /^https:\/\//);
  assert.ok(sms.source_heading);
});

/** The demo person's answers (the travel scene of demo:verify). */
function demoAnswers() {
  const answers = Object.fromEntries(questionsFor(demo.services).map((q) => [q.id, q.default]));
  return Object.assign(answers, {
    "google.step": "app", "google.sync": "yes", inbox: "gmail", passwords: "onepassword", "github.step": "app",
  });
}

test("explore: the caller's extra wins over the answers' off, and the caller's off wins over everything", () => {
  const answers = demoAnswers();
  const held = S.travelNoDevices;
  const sc = scenario({ questions: questionsFor(demo.services), answers });
  const sms = "google/password-sms";
  assert.ok(sc.off.includes(sms), "the answers turn the SMS way off");
  const base = explore(plain, { services: demo.services, held, answers });
  assert.equal(byId(base.accounts).google, "never");
  const tried = explore(plain, { services: demo.services, held, answers, extra: [sms] });
  assert.equal(byId(tried.accounts).google, "later");
  assert.ok(tried.never.max < base.never.max, JSON.stringify([tried.never, base.never]));
  // the same as running the cascade with the way moved from off to extra
  const scene = { held, extra: [...sc.extra, sms], off: sc.off.filter((w) => w !== sms) };
  const fast = reference({ ...scene }, plainData);
  const slow = reference({ ...scene, allowSlow: true }, plainData);
  for (const a of tried.accounts) assert.equal(a.status, fast.has(a.id) ? "now" : slow.has(a.id) ? "later" : "never", a.id);
  // off wins over extra
  const off = explore(plain, { services: demo.services, held, answers, extra: [sms], off: [sms] });
  assert.deepEqual(off.accounts, base.accounts);
  // off also takes out a way the answers turned on
  const noApp = explore(plain, { services: demo.services, held: S.all, answers, off: ["google/on-phone", "google/on-computer", "google/password-authapp"] });
  assert.notEqual(byId(noApp.accounts).google, "now");
});

/** Every answer combination explore assesses, worked out without queries. */
function referenceOutcomes(r, { held, answers = {} }) {
  const questions = questionsFor(demo.services);
  const open = questions.filter((q) => answers[q.id] === undefined);
  /** @type {Record<string, string>[]} */
  const choices = [{}];
  for (const q of open) for (const o of q.options) if (o.id !== q.default) choices.push({ [q.id]: o.id });
  let combos = [{}];
  for (const id of r.enumerated) {
    const q = questions.find((x) => x.id === id);
    combos = combos.flatMap((c) => q.options.map((o) => ({ ...c, [id]: o.id })));
  }
  const accounts = plainData.items.filter((i) => i.kind === "account").map((i) => i.id);
  const seen = new Map();
  for (const choice of [...choices, ...combos]) {
    const sc = scenario({ questions, answers: { ...answers, ...choice } });
    const scene = { held: [...held, ...sc.have], extra: sc.extra, off: sc.off };
    const fast = reference(scene, plainData);
    const slow = reference({ ...scene, allowSlow: true }, plainData);
    const out = Object.fromEntries(accounts.map((a) => [a, fast.has(a) ? "now" : slow.has(a) ? "later" : "never"]));
    seen.set(JSON.stringify(out), out);
  }
  return seen;
}

const outcomeKey = (/** @type {Record<string, string>} */ o) => JSON.stringify(Object.fromEntries(Object.entries(o).sort()));

test("explore outcomes: one per distinct result, matching the reference and the per-account statuses", () => {
  for (const args of [{ held: S.travelNoDevices }, { held: S.noPhone }, { held: S.travelNoDevices, answers: demoAnswers() }]) {
    const r = explore(plain, { services: demo.services, ...args });
    assert.ok(r.outcomes.length >= 1 && r.outcomes.length <= r.combinations);
    const keys = r.outcomes.map(outcomeKey);
    assert.equal(new Set(keys).size, keys.length, "no duplicates");
    // per account: the statuses seen across outcomes are the account's statuses
    for (const a of r.accounts) {
      const seen = new Set(r.outcomes.map((o) => o[a.id]));
      assert.deepEqual(["now", "later", "never"].filter((s) => seen.has(s)), a.statuses, a.id);
    }
    const nevers = r.outcomes.map((o) => Object.values(o).filter((s) => s === "never").length);
    assert.deepEqual({ min: Math.min(...nevers), max: Math.max(...nevers) }, r.never);
    // the same outcomes as the query-free reference (the slow cascade started from the fast one changes nothing)
    const want = [...referenceOutcomes(r, args).values()].map(outcomeKey).sort();
    assert.deepEqual([...keys].sort(), want);
  }
  const one = explore(plain, { services: demo.services, held: S.travelNoDevices, answers: demoAnswers() });
  assert.equal(one.outcomes.length, 1);
});

test("suggest counts match the one-statement cascade", () => {
  const accounts = new Set(plainData.items.filter((i) => i.kind === "account").map((i) => i.id));
  const sc = scenario({ questions: questionsFor(demo.services), answers: demoAnswers() });
  const scenes = [
    { held: S.travelNoDevices },
    { held: S.noPhone },
    { held: [...S.travelNoDevices, ...sc.have], extra: sc.extra, off: sc.off },
    { held: S.travelNoDevices, fresh: true },
  ];
  let checked = 0;
  for (const scene of scenes) {
    const { held, extra = [], off = [], fresh = false } = scene;
    const count = (/** @type {string[]} */ hold, /** @type {string[]} */ add, /** @type {boolean} */ allowSlow) =>
      cascadeOneShot(plain, {
        held: hold, extra: [...new Set([...extra, ...add])], off: off.filter((id) => !add.includes(id)), fresh, allowSlow,
      }).filter((id) => accounts.has(id)).length;
    const list = suggest(plain, scene);
    for (const c of list.slice(0, 4)) {
      const hold = [...new Set([...held, ...c.add])];
      assert.deepEqual(c.now, { before: count(held, [], false), after: count(hold, c.ways, false) }, c.id);
      assert.deepEqual(c.later, { before: count(held, [], true), after: count(hold, c.ways, true) }, c.id);
      checked += 1;
    }
    for (let k = 1; k < list.length; k += 1) {
      const [a, b] = [list[k - 1], list[k]];
      assert.ok(a.now.after > b.now.after || (a.now.after === b.now.after && a.later.after >= b.later.after), `${a.id} before ${b.id}`);
    }
  }
  assert.ok(checked >= 8, `${checked}`);
});

/** Keystones worked out without queries: block each candidate in turn and compare the slow cascades. */
function referenceKeystone({ held, extra = [], off = [], assumed = false }, d = plainData) {
  const accounts = d.items.filter((i) => i.kind === "account").map((i) => i.id);
  const base = reference({ held, extra, off, allowSlow: true }, d);
  const accountIds = new Set(accounts);
  const needed = new Set(
    d.ways
      .filter((w) => (w.on || extra.includes(w.id)) && !off.includes(w.id))
      .filter((w) => assumed || (w.basis !== "typical" && accountIds.has(w.of)))
      .flatMap((w) => w.needs),
  );
  const out = new Map();
  for (const id of base) {
    if (!needed.has(id)) continue;
    const into = d.ways.filter((w) => w.of === id).map((w) => w.id);
    const after = reference({ held: held.filter((x) => x !== id), extra, off: [...off, ...into], allowSlow: true }, d);
    const lost = accounts.filter((a) => base.has(a) && !after.has(a));
    if (lost.length) out.set(id, lost.sort());
  }
  return out;
}

test("keystone: the one thing most accounts hang on, matching the query-free reference", () => {
  const sc = scenario({ questions: questionsFor(demo.services), answers: {} });
  const all = [...new Set([...S.all, ...sc.have])];
  const without = (/** @type {string[]} */ ...gone) => all.filter((id) => !gone.includes(id));
  const scene = (/** @type {string[]} */ held) => ({ held, extra: sc.extra, off: sc.off });
  const { keystone } = whatif;
  const before = JSON.stringify(dump(plain));

  // without devices the phone number comes first: sourced ways into accounts ask for it
  const none = keystone(plain, scene(without("phone", "computer")));
  assert.equal(none[0].id, "number");
  assert.deepEqual([...none[0].accounts].sort(), ["apple", "google", "microsoft", "slack"]);
  assert.ok(!none.some((k) => k.id === "idcard"), "no sourced way into an account asks for the photo ID");

  // with every way counted the photo ID comes first: the carrier checks it, and the bank branch is assumed to
  const guessed = keystone(plain, { ...scene(without("phone", "computer")), assumed: true });
  assert.equal(guessed[0].id, "idcard");
  assert.deepEqual([...guessed[0].accounts].sort(), ["apple", "bank", "google", "microsoft", "slack"]);
  assert.equal(guessed[1].id, "number");
  assert.deepEqual(
    new Map(guessed.map((k) => [k.id, [...k.accounts].sort()])),
    referenceKeystone({ ...scene(without("phone", "computer")), assumed: true }),
  );

  const noPhone = keystone(plain, scene(without("phone")));
  assert.equal(noPhone[0].id, "computer");
  assert.deepEqual([...noPhone[0].accounts].sort(), ["1password", "github"]);

  const everything = keystone(plain, scene(all));
  assert.equal(everything[0].accounts.length, 1);

  for (const held of [without("phone", "computer"), without("phone"), all]) {
    const got = keystone(plain, scene(held));
    const want = referenceKeystone(scene(held));
    assert.deepEqual(new Map(got.map((k) => [k.id, [...k.accounts].sort()])), want);
    for (let k = 1; k < got.length; k += 1) assert.ok(got[k - 1].accounts.length >= got[k].accounts.length);
  }
  assert.equal(JSON.stringify(dump(plain)), before);
});

// --- the worst way the unanswered questions could be answered --------------------------------------------

const rankOf = { now: 2, later: 1, never: 0 };
const badness = (/** @type {{ status: string }[]} */ list) =>
  [list.filter((a) => a.status === "never").length, list.filter((a) => a.status === "later").length];

test("worstQuick and worst agree on the seven default accounts, for each thing lost; worst is no better than any combination explore tries", () => {
  const run = openMemory().run;
  syncCatalog(run, { services: DEFAULT_SERVICES });
  const questions = questionsFor(DEFAULT_SERVICES);
  for (const lost of [["phone"], ["computer"], ["phone", "computer"]]) {
    const held = defaultHeld(run).filter((id) => !lost.includes(id));
    const quick = worstQuick(run, { services: DEFAULT_SERVICES, held });
    const full = worst(run, { services: DEFAULT_SERVICES, held });
    assert.deepEqual(byId(quick.accounts), byId(full.accounts), lost.join("+"));
    assert.deepEqual(Object.keys(full.answers).sort(), questions.map((q) => q.id).sort());
    // what the answers give is what the statuses say
    assert.deepEqual(byId(explore(run, { services: DEFAULT_SERVICES, held, answers: full.answers }).accounts), byId(full.accounts));
    const ex = explore(run, { services: DEFAULT_SERVICES, held });
    assert.equal(badness(full.accounts)[0], ex.never.max, lost.join("+"));
    assert.equal(full.capped, ex.leftOut.length > 0);
  }
  // with both lost, five are gone at worst: Google asks for the authenticator app, which was on the phone
  const both = worst(run, { services: DEFAULT_SERVICES, held: defaultHeld(run).filter((id) => id !== "phone" && id !== "computer") });
  assert.deepEqual(badness(both.accounts), [5, 2]);
  assert.equal(both.answers["google.step"], "app");
  // the other answers stay at their defaults: no answer is moved that does not make it worse
  for (const q of questions.filter((x) => x.id !== "google.step")) assert.equal(both.answers[q.id], q.default, q.id);
});

test("worst keeps the given answers, and assess gives the statuses of other answers", () => {
  const run = openMemory().run;
  syncCatalog(run, { services: DEFAULT_SERVICES });
  const held = defaultHeld(run).filter((id) => id !== "phone" && id !== "computer");
  const w = worst(run, { services: DEFAULT_SERVICES, held, answers: { "google.step": "sms" } });
  assert.equal(w.answers["google.step"], "sms");
  assert.equal(byId(w.accounts).google, "later");
  const changed = w.assess({ ...w.answers, "google.step": "app" });
  assert.equal(byId(changed).google, "never");
  // an answer that turns on only ways that cannot work here can help nothing; one that can work may
  assert.equal(w.mayHelp("github.step", "app"), false); // the authenticator app was on the phone
  assert.equal(w.mayHelp("microsoft.step", "sms"), true);
  assert.equal(w.mayHelp("google.step", "key"), true); // the answer says you have a security key
  // the other accounts are no better for the worse answer
  for (const a of changed) assert.ok(rankOf[a.status] <= rankOf[byId(w.accounts)[a.id]], a.id);
});

test("worst finds two questions that only matter together, which screening one at a time does not", () => {
  const run = openMemory().run;
  init(run);
  loadPersona(run, {
    items: [
      { id: "key1", kind: "object", name: "Key 1", name_ja: "鍵1" },
      { id: "key2", kind: "object", name: "Key 2", name_ja: "鍵2" },
      { id: "acct", kind: "account", name: "Account", name_ja: "アカウント" },
      { id: "other", kind: "account", name: "Other", name_ja: "ほか" },
    ],
    ways: [
      { id: "acct/one", of: "acct", needs: ["key1"], on: true, slow: false, label: "One", label_ja: "1" },
      { id: "acct/two", of: "acct", needs: ["key2"], on: true, slow: false, label: "Two", label_ja: "2" },
      { id: "other/one", of: "other", needs: ["key1"], on: true, slow: false, label: "One", label_ja: "1" },
    ],
  });
  /** A yes/no question over one way (an answer of "no" turns it off). */
  const question = (/** @type {string} */ id, /** @type {string} */ way) => ({
    id, text: id, text_ja: id, default: "yes",
    options: [
      { id: "yes", label: "Yes", label_ja: "はい", on: [way], if: `${id} is on`, if_ja: `${id}がオン` },
      { id: "no", label: "No", label_ja: "いいえ", on: [], if: `${id} is off`, if_ja: `${id}がオフ` },
    ],
  });
  const args = { services: [], held: ["key1", "key2"], questions: [question("q1", "acct/one"), question("q2", "acct/two")] };
  // either way alone is enough, so turning off one at a time changes nothing
  const ex = explore(run, args);
  assert.deepEqual(ex.enumerated, []);
  assert.deepEqual(ex.never, { min: 0, max: 0 });
  const w = worst(run, args);
  assert.deepEqual(w.answers, { q1: "no", q2: "no" });
  assert.deepEqual(byId(w.accounts), { acct: "never", other: "now" });
  assert.equal(w.capped, false);
  // with one answered "yes", nothing is worse than the defaults, and the other stays at its default
  const given = worst(run, { ...args, answers: { q1: "yes" } });
  assert.deepEqual(given.answers, { q1: "yes", q2: "yes" });
  assert.deepEqual(byId(given.accounts), { acct: "now", other: "now" });
  // worstQuick climbs there too: a tie on the accounts goes to the answer that leaves fewer ways working
  assert.deepEqual(worstQuick(run, args).answers, { q1: "no", q2: "no" });
});

test("worst with a small cap is capped and still no better than worstQuick", () => {
  const run = openMemory().run;
  syncCatalog(run, { services: demo.services });
  const held = S.travelNoDevices;
  const small = worst(run, { services: demo.services, held, cap: 6 });
  assert.equal(small.capped, true);
  const quick = worstQuick(run, { services: demo.services, held });
  const [a, b] = [badness(small.accounts), badness(quick.accounts)];
  assert.ok(a[0] > b[0] || (a[0] === b[0] && a[1] >= b[1]), JSON.stringify({ small: a, quick: b }));
});
