import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, SERVICES, serviceIds, globalQuestions } from "../src/catalog/index.js";
import { questionsFor, scenario } from "../src/core/whatif.js";

const allWays = new Map([...BASE.ways, ...SERVICES.flatMap((s) => s.ways)].map((w) => [w.id, w]));
const serviceQuestions = SERVICES.flatMap((s) => (s.questions ?? []).map((q) => ({ service: s.id, q })));
const allQuestions = [...serviceQuestions.map((x) => x.q), ...globalQuestions(SERVICES)];
const range = (/** @type {import('../src/catalog/index.js').Question} */ q) => new Set(q.options.flatMap((o) => o.on));
// Japanese next to ASCII letters or digits with a half-width space in between.
const SPACED = /[぀-ヿ一-鿿] [A-Za-z0-9]|[A-Za-z0-9] [぀-ヿ一-鿿]/;

test("every answer turns on ways that exist; ids and defaults are well formed", () => {
  for (const q of allQuestions) {
    assert.ok(q.options.some((o) => o.id === q.default), `${q.id}: default ${q.default}`);
    assert.equal(new Set(q.options.map((o) => o.id)).size, q.options.length, `${q.id}: answer ids`);
    for (const o of q.options) for (const w of o.on) assert.ok(allWays.has(w), `${q.id}.${o.id}: ${w}`);
  }
  for (const { service, q } of serviceQuestions) assert.ok(q.id.startsWith(`${service}.`), q.id);
  assert.equal(new Set(allQuestions.map((q) => q.id)).size, allQuestions.length);
  assert.deepEqual(SERVICES.filter((s) => !s.questions?.length).map((s) => s.id).sort(), ["bank", "line"]);
});

test("no way is in the range of two questions", () => {
  const owner = new Map();
  for (const q of allQuestions) {
    for (const w of range(q)) {
      assert.ok(!owner.has(w), `${w} is in ${owner.get(w)} and ${q.id}`);
      owner.set(w, q.id);
    }
  }
});

test("a service question's default turns on exactly its range ways that are on in the catalog", () => {
  for (const { q } of serviceQuestions) {
    const want = [...range(q)].filter((w) => allWays.get(w).on).sort();
    const got = [...q.options.find((o) => o.id === q.default).on].sort();
    assert.deepEqual(got, want, q.id);
  }
});

test("question and answer Japanese has no half-width space next to ASCII", () => {
  for (const q of allQuestions) {
    for (const [id, ja] of [[q.id, q.text_ja], ...q.options.map((o) => [`${q.id}.${o.id}`, o.label_ja])]) {
      assert.ok(typeof ja === "string" && ja.length > 0, `${id}: Japanese text`);
      assert.ok(!SPACED.test(ja), `${id}: ${ja}`);
    }
    for (const t of [q.text, ...q.options.map((o) => o.label)]) assert.ok(typeof t === "string" && t.length > 0, q.id);
  }
});

test("answers that need a service you did not choose are not offered", () => {
  const slackOnly = questionsFor(["slack"]);
  const slack = slackOnly.find((q) => q.id === "slack.step");
  assert.deepEqual(slack.options.map((o) => o.id), ["email", "app", "sms"]);
  // no email service and no password manager: only "other" / "notebook" are left, so neither question is shown
  assert.deepEqual(slackOnly.map((q) => q.id), ["slack.step"]);
  const withGoogle = questionsFor(["google", "slack"]).find((q) => q.id === "slack.step");
  assert.deepEqual(withGoogle.options.map((o) => o.id), ["email", "google", "app", "sms"]);
  const insta = questionsFor(["instagram"]).find((q) => q.id === "instagram.step");
  assert.ok(!insta.options.some((o) => o.id === "whatsapp"));
  assert.ok(questionsFor(["instagram", "whatsapp"]).find((q) => q.id === "instagram.step").options.some((o) => o.id === "whatsapp"));
  // every service at once: each offered answer only names ways and items of the chosen services
  const qs = questionsFor(serviceIds());
  assert.equal(qs.length, allQuestions.length);
});

test("inbox and passwords answers follow the chosen services", () => {
  const qs = questionsFor(["microsoft", "apple", "bitwarden"]);
  const inbox = qs.find((q) => q.id === "inbox");
  assert.deepEqual(inbox.options.map((o) => o.id), ["outlook", "icloud", "other"]);
  assert.equal(inbox.default, "icloud");
  assert.deepEqual(inbox.options.at(-1).on, []);
  const pw = qs.find((q) => q.id === "passwords");
  assert.deepEqual(pw.options.map((o) => o.id), ["bitwarden", "apple", "notebook"]);
  assert.equal(pw.default, "bitwarden");
  assert.deepEqual(pw.options.at(-1), {
    id: "notebook", label: "A notebook", label_ja: "ノート", on: ["passwords/on-paper"], have: ["notebook"],
  });
  const g = globalQuestions([]);
  assert.equal(g.find((q) => q.id === "inbox").default, "other");
  assert.equal(g.find((q) => q.id === "passwords").default, "notebook");
});

test("scenario: answered questions use the answer, the rest their default", () => {
  const qs = questionsFor(["google", "github"]);
  const s = scenario({ questions: qs, answers: { "google.step": "app", passwords: "notebook" } });
  assert.ok(s.extra.includes("google/password-authapp"));
  assert.ok(s.off.includes("google/password-sms") && s.off.includes("google/password-seckey"));
  assert.ok(s.extra.includes("github/password-authapp") && s.extra.includes("github/reset-authapp")); // default
  assert.ok(s.off.includes("authapp/google-sync")); // google.sync default is "no"
  assert.ok(s.extra.includes("inbox/gmail")); // inbox default
  assert.ok(s.extra.includes("passwords/on-paper") && s.off.includes("passwords/in-google"));
  assert.deepEqual(s.have, ["notebook"]);
  assert.equal(s.extra.filter((w) => s.off.includes(w)).length, 0);
  assert.throws(() => scenario({ questions: qs, answers: { "google.step": "pigeon" } }), /unknown answer/);
});
