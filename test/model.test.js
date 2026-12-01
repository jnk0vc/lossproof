import { test } from "node:test";
import assert from "node:assert/strict";
import { openMemory } from "../src/engine/wasm-node.js";
import { questionsFor } from "../src/core/whatif.js";
import { createModel, DEFAULT_SERVICES } from "../web/model.js";
import { WORDS } from "../web/words.js";

// What the page draws for the seven default accounts, in a WASM memory DB like the worker's.
const model = createModel(openMemory().run);
const show = (lost, more = {}) =>
  model.result({ services: DEFAULT_SERVICES, lost, answers: {}, skipped: [], trying: null, picked: null, ...more });
const statuses = (r) => Object.fromEntries(r.accounts.map((a) => [a.id, a.status]));
const keystones = (r) => [...r.things.filter((t) => t.keystone), ...r.accounts.filter((a) => a.keystone)];

test("nothing lost: every account opens, and the page asks you to press what you might lose", () => {
  const r = show([]);
  assert.equal(r.headline, "Press the things you might lose.");
  assert.equal(r.sub, "Lossproof shows which accounts you could still get into.");
  assert.deepEqual(r.accounts.map((a) => a.id), DEFAULT_SERVICES);
  for (const a of r.accounts) {
    assert.equal(a.status, "now", a.id);
    assert.equal(a.note, null, a.id);
    assert.equal(a.sure, true, a.id);
  }
  assert.deepEqual(
    r.things.map(({ id, art, lost, canLose }) => ({ id, art, lost, canLose })),
    [
      { id: "phone", art: "phone", lost: false, canLose: true },
      { id: "computer", art: "laptop", lost: false, canLose: true },
    ],
  );
  assert.deepEqual(keystones(r), []); // no keystone until something is lost
  assert.equal(r.question, null);
  assert.equal(r.add, null); // nothing to improve
});

test("the phone lost: the bank waits for the carrier shop, and losing the laptop too would lock out two", () => {
  const r = show(["phone"]);
  assert.equal(r.headline, "One account has to wait.");
  assert.equal(r.sub, "You can still get into the rest right away.");
  assert.deepEqual(statuses(r), {
    google: "now", apple: "now", microsoft: "now", github: "now", "1password": "now", slack: "now", bank: "later",
  });
  assert.equal(r.accounts.find((a) => a.id === "bank").note, "after a visit to a carrier shop");
  assert.equal(r.things.find((t) => t.id === "phone").lost, true);
  // the keystone is a thing you still have and could lose: the note says what losing it does, in red
  assert.deepEqual(keystones(r).map((k) => [k.id, k.note]), [["computer", "lose this too and 2 accounts are gone"]]);
  assert.deepEqual(r.things.map((t) => [t.id, t.warn]), [["phone", false], ["computer", true]]);
  // and it is right: losing the laptop too locks out two accounts that are open now
  const both = show(["phone", "computer"]);
  assert.equal(r.accounts.filter((a) => a.status !== "gone" && statuses(both)[a.id] === "gone").length, 2);
});

test("both lost: GitHub and 1Password are gone, the rest wait, the phone number is the keystone", () => {
  const r = show(["phone", "computer"]);
  assert.equal(r.headline, "You are locked out of two accounts.");
  assert.equal(r.sub, "Five more open only after a wait. This assumes the most common setup.");
  assert.deepEqual(statuses(r), {
    google: "later", apple: "later", microsoft: "later", github: "gone", "1password": "gone", slack: "later", bank: "later",
  });
  // The carrier shop is written once, next to the phone number; no tile repeats it.
  for (const a of r.accounts) assert.equal(a.note, null, a.id);
  assert.ok(r.accounts.some((a) => !a.sure)); // the sub says it assumes the most common setup
  assert.deepEqual(
    r.things.map(({ id, art, lost, keystone, note, wait, warn }) => ({ id, art, lost, keystone, note, wait, warn })),
    [
      { id: "phone", art: "phone", lost: true, keystone: false, note: null, wait: null, warn: false },
      { id: "computer", art: "laptop", lost: true, keystone: false, note: null, wait: null, warn: false },
      {
        id: "number", art: "sim", lost: false, keystone: true,
        note: "4 accounts depend on this", wait: "back after a visit to a carrier shop", warn: false,
      },
    ],
  );
  assert.ok(r.question, "a question that changes something");
  assert.equal(r.add, null);
});

test("quick draws the scene the full result keeps; the full result adds the next step and what is assumed", () => {
  const m = createModel(openMemory().run);
  const input = (lost, more = {}) => ({ services: DEFAULT_SERVICES, lost, answers: {}, skipped: [], trying: null, picked: null, ...more });
  // everything but the next step, the "assumes" sentence and how sure each status is
  const drawn = ({ things, accounts, headline, reason }) => ({ things, headline, reason, accounts: accounts.map(({ sure, ...a }) => a) });
  const scenes = [
    input([]),
    input(["phone"]),
    input(["computer"], { picked: "github" }),
    input(["phone", "computer"]),
    input(["phone", "computer"], { answers: { "google.step": "app" } }),
  ];
  for (const sc of scenes) {
    const q = m.quick(sc);
    assert.equal(q.partial, true, JSON.stringify(sc));
    assert.equal(q.question, null);
    assert.equal(q.add, null);
    const r = m.result(sc);
    assert.equal(r.partial, false);
    assert.deepEqual(drawn(q), drawn(r), JSON.stringify(sc));
    assert.equal(q.sub, r.sub.replace(/ ?This assumes the most common setup\.$/, ""));
    assert.deepEqual(m.quick(sc), r, "once the full result is known, quick gives it");
  }
  const both = m.result(input(["phone", "computer"]));
  assert.equal(both.sub, "Five more open only after a wait. This assumes the most common setup.");
});

test("with every question answered nothing is assumed, and the statuses stay those of the default answers", () => {
  const defaults = Object.fromEntries(questionsFor(DEFAULT_SERVICES).map((q) => [q.id, q.default]));
  const open = show(["phone", "computer"]);
  const answered = show(["phone", "computer"], { answers: defaults });
  assert.deepEqual(statuses(answered), statuses(open));
  for (const a of answered.accounts) assert.equal(a.sure, true, a.id);
  assert.equal(answered.sub, "Five more open only after a wait.");
  assert.equal(answered.question, null);
});

test("pressing a tile gives its reason with the source", () => {
  const r = show(["phone", "computer"], { picked: "google" });
  assert.ok(r.reason.text.length > 0);
  assert.match(r.reason.source, /^https:\/\//);
  assert.equal(show(["phone", "computer"], { picked: "nope" }).reason, null);
});

// The same scenes in Japanese.
const ja = (lost, more = {}) => show(lost, { lang: "ja", ...more });

test("ja, nothing lost: the page asks you to press what you might lose", () => {
  const r = ja([]);
  assert.equal(r.headline, "なくすかもしれない物を押してください。");
  assert.equal(r.sub, "どのアカウントに入れなくなるかが分かります。");
  assert.deepEqual(r.things.map((t) => t.name), ["スマホ", "ノートパソコン"]);
  assert.equal(r.accounts.find((a) => a.id === "bank").name, "銀行");
  assert.equal(r.accounts.find((a) => a.id === "google").name, "Google");
});

test("ja, the phone lost: the laptop warns, and the bank waits for the carrier shop", () => {
  const r = ja(["phone"]);
  assert.equal(r.headline, "1つのアカウントは、すぐには入れません。");
  assert.equal(r.sub, "残りには今すぐ入れます。");
  assert.equal(r.things.find((t) => t.id === "computer").note, "これもなくすと2つに入れない");
  assert.equal(r.accounts.find((a) => a.id === "bank").note, "携帯会社の店に行ったあと");
  assert.deepEqual([r.add.label, r.add.note], ["セキュリティキーを足す", "家のパソコンがなくても、2つのうち1つに入れます"]);
});

test("ja, both lost: two locked out, five wait, the phone number is the keystone", () => {
  const r = ja(["phone", "computer"], { picked: "google" });
  assert.equal(r.headline, "2つのアカウントに入れなくなります。");
  assert.equal(r.sub, "あと5つは、待てば入れます。よくある設定を仮に置いた結果です。");
  const key = r.things.find((t) => t.keystone);
  assert.deepEqual([key.name, key.note, key.wait], ["電話番号", "これがないと4つに入れない", "携帯会社の店に行ったあとに戻る"]);
  assert.equal(r.question.text, "パスワードのあと、Googleは何を求めますか?");
  assert.deepEqual(r.question.options.map(([, label]) => label), ["SMSのコード", "認証アプリのコード", "セキュリティキー"]);
  assert.equal(r.reason.text, "パスワードとSMSか電話のコード。");
});

test("ja does not change the English result, and each language is kept apart", () => {
  const en = show(["phone", "computer"]);
  ja(["phone", "computer"]);
  assert.deepEqual(show(["phone", "computer"]), en);
  assert.equal(show(["phone"], { lang: "en" }).headline, "One account has to wait.");
});

test("WORDS has the same keys, of the same types, in English and Japanese", () => {
  const shape = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) =>
    [k, v && typeof v === "object" ? shape(v) : typeof v]));
  assert.deepEqual(shape(WORDS.ja), shape(WORDS.en));
});
