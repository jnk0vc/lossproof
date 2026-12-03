import { test } from "node:test";
import assert from "node:assert/strict";
import { openMemory } from "../src/engine/wasm-node.js";
import { questionsFor } from "../src/core/whatif.js";
import { listWays, listRoots } from "../src/core/store.js";
import { Q } from "../src/core/queries.js";
import { createModel, cleanHave, DEFAULT_SERVICES } from "../web/model.js";
import { WORDS } from "../web/words.js";

// What the page draws for the seven default accounts, in a WASM memory DB like the worker's.
const model = createModel(openMemory().run);
const show = (lost, more = {}) =>
  model.result({ services: DEFAULT_SERVICES, lost, answers: {}, have: [], picked: null, ...more });
const statuses = (r) => Object.fromEntries(r.accounts.map((a) => [a.id, a.status]));
const keystones = (r) => [...r.things.filter((t) => t.keystone), ...r.accounts.filter((a) => a.keystone)];
/** Each row as [id, text, the accounts it gets back and how]. */
const rows = (r) => r.ifs.map((x) => [x.id, x.text, x.rescues.map((a) => `${a.name}:${a.status}`).join(" ")]);
const BOTH = ["phone", "computer"];

test("nothing lost: every account opens, the page asks you to press what you might lose, and there are no rows", () => {
  const r = show([]);
  assert.equal(r.headline, "Press the things you might lose.");
  assert.equal(r.sub, "Lossproof shows which accounts you could still get into.");
  assert.deepEqual(r.accounts.map((a) => a.id), DEFAULT_SERVICES);
  for (const a of r.accounts) {
    assert.equal(a.status, "now", a.id);
    assert.equal(a.note, null, a.id);
  }
  assert.deepEqual(
    r.things.map(({ id, art, lost, canLose }) => ({ id, art, lost, canLose })),
    [
      { id: "phone", art: "phone", lost: false, canLose: true },
      { id: "computer", art: "laptop", lost: false, canLose: true },
    ],
  );
  assert.deepEqual(keystones(r), []); // no keystone until something is lost
  assert.deepEqual(r.ifs, []);
  assert.equal(r.partial, false);
});

test("the phone lost: the bank waits for the carrier shop whatever the answers, and the laptop warns what losing it too does", () => {
  const r = show(["phone"]);
  // no answer changes anything here, so the headline does not say "at worst"
  assert.equal(r.headline, "One account has to wait.");
  assert.equal(r.sub, "You can still get into the rest right away.");
  assert.deepEqual(statuses(r), {
    google: "now", apple: "now", microsoft: "now", github: "now", "1password": "now", slack: "now", bank: "later",
  });
  assert.equal(r.accounts.find((a) => a.id === "bank").note, "after a visit to a carrier shop");
  assert.equal(r.things.find((t) => t.id === "phone").lost, true);
  assert.deepEqual(r.ifs, []);
  // the keystone is a thing you still have and could lose: the note says what losing it does at worst, in red
  assert.deepEqual(keystones(r).map((k) => [k.id, k.note]), [["computer", "lose this too and five accounts are gone"]]);
  assert.deepEqual(r.things.map((t) => [t.id, t.warn]), [["phone", false], ["computer", true]]);
  // and it is what the page says once the laptop is pressed too
  const both = show(BOTH);
  assert.equal(r.accounts.filter((a) => a.status !== "gone" && statuses(both)[a.id] === "gone").length, 5);
});

test("both lost: at worst five are gone and two wait; each row says what it gets back", () => {
  const r = show(BOTH);
  assert.equal(r.headline, "At worst, you are locked out of five accounts.");
  assert.equal(r.sub, "Two more open only after a wait.");
  assert.deepEqual(statuses(r), {
    google: "gone", apple: "later", microsoft: "gone", github: "gone", "1password": "gone", slack: "gone", bank: "later",
  });
  // The keystone is the phone number: the Apple password blocks as much, but a password kept in the head is
  // passed over. The carrier shop is written once, next to the number, not again on Apple's tile.
  assert.equal(r.accounts.find((a) => a.id === "apple").note, null);
  const key = r.things.find((t) => t.keystone);
  assert.deepEqual([key.id, key.note, key.wait], ["number", "one account depends on this", "back after a visit to a carrier shop"]);
  assert.deepEqual(r.things.map((t) => [t.id, t.lost]).slice(0, 2), [["phone", true], ["computer", true]]);
  // Each row says what it saves at worst, once it is true and the other answers are again at their worst:
  // a security key saves Google alone, since the reset emails may not go to Gmail. Rows about different
  // accounts come first; what saves nothing by itself, but is one of the things an account needs, comes last.
  assert.deepEqual(rows(r), [
    ["have:seckey", "you have added a security key", "Google:now"],
    ["answer:apple.step:key", "Apple checks you with a security key", "Apple:now"],
    ["answer:microsoft.step:sms", "Microsoft checks you with a code by text", "Microsoft:later"],
    ["answer:slack.step:apple", "you sign in to Slack with Apple", "Slack:later"],
    ["answer:google.step:key", "Google checks you with a security key", "Google:now"],
    ["have:google.codes", "you have kept Google backup codes", "Google:now"],
    ["answer:google.step:sms", "Google checks you with a code by text", "Google:later"],
    ["have:1password.kit", "you have kept your 1Password Emergency Kit", "1Password:closer"],
    ["answer:inbox:icloud", "your password reset emails arrive at iCloud Mail", "Microsoft:closer Slack:closer"],
  ]);
  assert.equal(r.more, false);
  assert.ok(r.ifs.every((x) => !x.pressed));
});

test("both lost: pressing a row changes the tiles and keeps the row, pressed; pressing it again goes back", () => {
  const before = show(BOTH);
  const step = (r) => r.ifs.filter((x) => x.id.startsWith("answer:google.step:")).map((x) => [x.id, x.pressed]);
  assert.deepEqual(step(before), [["answer:google.step:key", false], ["answer:google.step:sms", false]]);
  const sms = show(BOTH, { answers: { "google.step": "sms" } });
  assert.equal(statuses(sms).google, "later");
  assert.equal(sms.headline, "At worst, you are locked out of four accounts.");
  assert.deepEqual(rows(sms)[0], ["answer:google.step:sms", "Google checks you with a code by text", "Google:later"]);
  assert.ok(sms.ifs.slice(1).every((x) => !x.pressed));
  // the other answer to the same question is gone
  assert.deepEqual(step(sms), [["answer:google.step:sms", true]]);
  assert.deepEqual(show(BOTH, { answers: {} }), before);

  // a "have" row: pressed, it is held and turned on, and it stays first
  const key = show(BOTH, { have: ["seckey"] });
  assert.equal(statuses(key).google, "now");
  assert.deepEqual(rows(key)[0], ["have:seckey", "you have added a security key", "Google:now"]);
  assert.equal(key.ifs[0].pressed, true);
  assert.ok(!key.things.some((t) => t.id === "seckey"), "the pressed row says it; no drawing is added");
  // here two answers to where reset emails arrive would help; pressing one takes the other away
  const inbox = (r) => r.ifs.filter((x) => x.id.startsWith("answer:inbox:")).map((x) => [x.id, x.pressed]);
  assert.deepEqual(inbox(key), [["answer:inbox:gmail", false], ["answer:inbox:icloud", false]]);
  const gmail = show(BOTH, { have: ["seckey"], answers: { inbox: "gmail" } });
  assert.deepEqual(inbox(gmail), [["answer:inbox:gmail", true]]);
  // GitHub opens through the reset email; Microsoft and Slack stay gone, as their own questions now take their worst answer
  assert.deepEqual([statuses(key).github, statuses(gmail).github], ["gone", "now"]);
  assert.deepEqual([statuses(gmail).microsoft, statuses(gmail).slack], ["gone", "gone"]);
  assert.equal(gmail.headline, "At worst, you are locked out of three accounts.");
  assert.deepEqual(show(BOTH, { have: ["seckey"], answers: {} }), key);
  assert.deepEqual(show(BOTH, { have: [] }), before);
});

test("quick draws the scene the full result keeps; the full result adds the rows", () => {
  const m = createModel(openMemory().run);
  const input = (lost, more = {}) => ({ services: DEFAULT_SERVICES, lost, answers: {}, have: [], picked: null, ...more });
  const drawn = ({ things, accounts, headline, sub, reason }) => ({ things, accounts, headline, sub, reason });
  const scenes = [
    input([]),
    input(["phone"]),
    input(["computer"], { picked: "github" }),
    input(BOTH),
    input(BOTH, { answers: { "google.step": "app" } }),
    input(BOTH, { have: ["seckey"], picked: "google" }),
  ];
  for (const sc of scenes) {
    const q = m.quick(sc);
    assert.equal(q.partial, true, JSON.stringify(sc));
    assert.equal(q.ifs, null);
    const r = m.result(sc);
    assert.equal(r.partial, false);
    assert.deepEqual(drawn(q), drawn(r), JSON.stringify(sc));
    assert.deepEqual(m.quick(sc), r, "once the full result is known, quick gives it");
  }
});

test("with every question answered nothing is at worst: the statuses of those answers, and only the pressed rows for questions", () => {
  const defaults = Object.fromEntries(questionsFor(DEFAULT_SERVICES).map((q) => [q.id, q.default]));
  const r = show(BOTH, { answers: defaults });
  assert.equal(r.headline, "You are locked out of two accounts.");
  assert.equal(r.sub, "Five more open only after a wait.");
  assert.deepEqual(statuses(r), {
    google: "later", apple: "later", microsoft: "later", github: "gone", "1password": "gone", slack: "later", bank: "later",
  });
  const answered = r.ifs.filter((x) => x.kind === "answer");
  assert.equal(answered.length, Object.keys(defaults).length);
  assert.ok(answered.every((x) => x.pressed));
  // with the phone number as the keystone, the carrier shop is written once, next to it
  const key = r.things.find((t) => t.keystone);
  assert.deepEqual([key.id, key.note, key.wait], ["number", "four accounts depend on this", "back after a visit to a carrier shop"]);
  for (const a of r.accounts) assert.equal(a.note, null, a.id);
});

test("an older input with skipped or trying, and unknown answers or things, change nothing", () => {
  const r = show(BOTH);
  assert.deepEqual(show(BOTH, { skipped: ["google.step"], trying: { id: "seckey", add: ["seckey"], ways: [] } }), r);
  assert.deepEqual(show(BOTH, { answers: { "google.step": "pigeon", nope: "x" }, have: ["nope", "google/password-sms"] }), r);
});

test("each kind of thing a person can have reads as a condition, in both languages", () => {
  const services = ["google", "apple", "github", "1password", "bitwarden", "telegram", "line"];
  const have = ["seckey", "notebook", "google.codes", "1password.kit", "bitwarden.contact", "telegram/on-computer", "line/passkey-apple"];
  const said = (lang) => Object.fromEntries(model.result({ services, lost: BOTH, answers: {}, have, picked: null, lang })
    .ifs.filter((x) => x.kind === "have").map((x) => [x.id.slice(5), [x.pressed, x.text]]));
  assert.deepEqual(said("en"), {
    seckey: [true, "you have added a security key"],
    notebook: [true, "you have kept a password notebook"],
    "google.codes": [true, "you have kept Google backup codes"],
    "1password.kit": [true, "you have kept your 1Password Emergency Kit"],
    "bitwarden.contact": [true, "you have a Bitwarden trusted emergency contact"],
    "telegram/on-computer": [true, "you have turned on: Telegram on your computer is signed in"],
    // the label does not name LINE, so the sentence does
    "line/passkey-apple": [true, "you have turned on for LINE: Passkey, on a new iPhone signed in to the same Apple Account"],
  });
  assert.deepEqual(said("ja"), {
    seckey: [true, "セキュリティキーを登録していたら"],
    notebook: [true, "パスワードをノートに控えていたら"],
    "google.codes": [true, "Googleのバックアップコードを控えていたら"],
    "1password.kit": [true, "1PasswordのEmergency Kitを手元に置いていたら"],
    "bitwarden.contact": [true, "Bitwardenの緊急アクセスの連絡先がいたら"],
    "telegram/on-computer": [true, "「パソコンのTelegramにログイン済み」を設定していたら"],
    "line/passkey-apple": [true, "LINEで「同じAppleアカウントでサインインした新しいiPhoneでパスキーを使う」を設定していたら"],
  });
  assert.equal(WORDS.en.havePrepared("Apple recovery key"), "you have prepared: Apple recovery key");
  assert.equal(WORDS.ja.havePrepared("Appleの復旧キーの控え"), "Appleの復旧キーの控えを用意していたら");
});

test("cleanHave keeps things a person can say they have, in catalog order", () => {
  assert.deepEqual(cleanHave(DEFAULT_SERVICES, ["1password.kit", "seckey", "nope", "seckey"]), ["seckey", "1password.kit"]);
  // a way a question decides has the question's rows; a way already on, or one for a service not chosen, is not offered
  assert.deepEqual(cleanHave(DEFAULT_SERVICES, ["google/password-sms", "google/on-phone", "line/on-computer"]), []);
  assert.deepEqual(cleanHave(["line"], ["line/on-computer"]), ["line/on-computer"]);
  assert.deepEqual(cleanHave(DEFAULT_SERVICES, "seckey"), []);
});

test("the file for an AI agent keeps the common setup, and writes in what the person pressed", () => {
  const meta = (d) => d.nodes.find((n) => n.labels.includes("Meta")).props;
  const plain = model.exportDump({ services: DEFAULT_SERVICES, answers: {} });
  assert.deepEqual(meta(plain).said, []);
  assert.equal(meta(plain).assumed.length, questionsFor(DEFAULT_SERVICES).length); // not the worst answers
  const d = model.exportDump({ services: DEFAULT_SERVICES, answers: { "google.step": "app" }, have: ["seckey", "nope"] });
  assert.deepEqual(meta(d).said, ["you have added a security key"]);
  assert.equal(d.nodes.find((n) => n.props.id === "seckey").props.have, true);
  assert.equal(d.nodes.find((n) => n.props.id === "google/password-seckey").props.on, true);
  assert.equal(meta(d).assumed.length, questionsFor(DEFAULT_SERVICES).length - 1);
});

test("pressing a tile gives its reason with the source", () => {
  const r = show(BOTH, { answers: { "google.step": "sms" }, picked: "google" });
  assert.ok(r.reason.text.length > 0);
  assert.match(r.reason.source, /^https:\/\//);
  assert.equal(show(BOTH, { picked: "nope" }).reason, null);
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
  assert.equal(r.things.find((t) => t.id === "computer").note, "これもなくすと5つに入れない");
  assert.equal(r.accounts.find((a) => a.id === "bank").note, "携帯会社の店に行ったあと");
  assert.deepEqual(r.ifs, []);
});

test("ja, both lost: at worst five are gone, the rows in Japanese, and a pressed row", () => {
  const r = ja(BOTH);
  assert.equal(r.headline, "最悪の場合、5つのアカウントに入れなくなります。");
  assert.equal(r.sub, "あと2つは、待てば入れます。");
  assert.deepEqual(rows(r), [
    ["have:seckey", "セキュリティキーを登録していたら", "Google:now"],
    ["answer:apple.step:key", "Appleの確認がセキュリティキー", "Apple:now"],
    ["answer:microsoft.step:sms", "Microsoftの確認がSMSのコード", "Microsoft:later"],
    ["answer:slack.step:apple", "SlackにAppleでログインしている", "Slack:later"],
    ["answer:google.step:key", "Googleの確認がセキュリティキー", "Google:now"],
    ["have:google.codes", "Googleのバックアップコードを控えていたら", "Google:now"],
    ["answer:google.step:sms", "Googleの確認がSMSのコード", "Google:later"],
    ["have:1password.kit", "1PasswordのEmergency Kitを手元に置いていたら", "1Password:closer"],
    ["answer:inbox:icloud", "再設定のメールがiCloudメールに届く", "Microsoft:closer Slack:closer"],
  ]);
  // the sentence the page writes around each condition
  assert.equal(WORDS.ja.ifAnswer(r.ifs.find((x) => x.id === "answer:google.step:sms").text), "もしGoogleの確認がSMSのコードなら");
  assert.equal(WORDS.ja.ifHave(r.ifs[0].text), "もしセキュリティキーを登録していたら");
  assert.equal(WORDS.en.ifAnswer("Google checks you with a code by text"), "If Google checks you with a code by text");

  const sms = ja(BOTH, { answers: { "google.step": "sms" }, picked: "google" });
  assert.equal(sms.headline, "最悪の場合、4つのアカウントに入れなくなります。");
  assert.deepEqual(rows(sms)[0], ["answer:google.step:sms", "Googleの確認がSMSのコード", "Google:later"]);
  assert.equal(sms.ifs[0].pressed, true);
  assert.equal(sms.reason.text, "パスワードとSMSか電話のコード。");
  const key = ja(BOTH, { have: ["seckey"], answers: { inbox: "gmail" } });
  // what was pressed comes first: the answers, then the things kept
  assert.deepEqual(key.ifs.filter((x) => x.pressed).map((x) => x.text), ["再設定のメールがGmailに届く", "セキュリティキーを登録していたら"]);
  assert.deepEqual(ja(BOTH, { answers: {} }), r);
});

test("ja does not change the English result, and each language is kept apart", () => {
  const en = show(BOTH);
  ja(BOTH);
  assert.deepEqual(show(BOTH), en);
  assert.equal(show(["phone"], { lang: "en" }).headline, "One account has to wait.");
});

test("WORDS has the same keys, of the same types, in English and Japanese", () => {
  const shape = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) =>
    [k, v && typeof v === "object" ? shape(v) : typeof v]));
  assert.deepEqual(shape(WORDS.ja), shape(WORDS.en));
});

test("the headline says at worst in both languages", () => {
  assert.equal(WORDS.en.atWorst(WORDS.en.haveToWait(3)), "At worst, three accounts have to wait.");
  assert.equal(WORDS.en.atWorst(WORDS.en.lockedOut(2)), "At worst, you are locked out of two accounts.");
  assert.equal(WORDS.ja.atWorst(WORDS.ja.haveToWait(3)), "最悪の場合、3つのアカウントは、すぐには入れません。");
  assert.equal(WORDS.ja.atWorst(WORDS.ja.lockedOut(2)), "最悪の場合、2つのアカウントに入れなくなります。");
});

test("pressing a row gives what the row said, for every row, and a few rows are the first of them all", () => {
  for (const lost of [BOTH]) {
    const all = show(lost);
    const few = model.result({ services: DEFAULT_SERVICES, lost, answers: {}, have: [], picked: null, lang: "en", rows: 3 });
    assert.deepEqual(few.ifs.map((x) => x.id), all.ifs.slice(0, 3).map((x) => x.id));
    assert.equal(few.more, true);
    assert.deepEqual(statuses(few), statuses(all));
    for (const row of all.ifs) {
      const [kind, ...rest] = row.id.split(":");
      const next = kind === "answer"
        ? show(lost, { answers: { [rest[0]]: rest.slice(1).join(":") } })
        : show(lost, { have: [rest.join(":")] });
      const got = statuses(next);
      const before = statuses(all);
      for (const a of row.rescues) {
        // 'closer': one of the things that account needs, and not enough by itself
        assert.equal(got[a.id], a.status === "closer" ? before[a.id] : a.status, `${row.id}: ${a.id}`);
      }
    }
  }
});

test("the Emergency Kit saves nothing by itself; once it is kept, 1Password has rows of its own", () => {
  const before = show(BOTH);
  assert.ok(!before.ifs.some((x) => x.rescues.some((a) => a.id === "1password" && a.status !== "closer")));
  const kept = show(BOTH, { have: ["1password.kit"] });
  assert.equal(statuses(kept)["1password"], "gone");
  assert.deepEqual(
    kept.ifs.filter((x) => x.rescues.some((a) => a.id === "1password")).map((x) => [x.id, x.rescues[0].status]),
    [["answer:1password.step:key", "now"], ["answer:1password.step:no", "now"]],
  );
});

// --- the pull: what took each account down, and the headline counting up ------------------------------------

/** Each account that is not open right away as "by>id@step", in the order of the page. */
const pulls = (r) => r.accounts.filter((a) => a.status !== "now").map((a) => `${a.by}>${a.id}@${a.step}`);

test("the pull: each closed account names what took it down, a lost thing or another account", () => {
  const none = show([]);
  for (const a of none.accounts) assert.deepEqual([a.by, a.step, a.roots], [null, null, []], a.id);
  assert.deepEqual(none.counting, []);

  const phone = show(["phone"]);
  assert.deepEqual(pulls(phone), ["phone>bank@1"]);
  assert.deepEqual(phone.counting, []); // nothing is gone for good, so there is nothing to count

  const both = show(BOTH);
  // Google goes with the things lost, and takes Microsoft and Slack with it (their reset mail goes to Gmail at worst)
  assert.deepEqual(pulls(both), [
    "phone>google@1", "phone>apple@1", "google>microsoft@2", "phone>github@1", "computer>1password@1", "google>slack@2", "phone>bank@1",
  ]);
  // with both lost, either one back would open these again: the page draws from the one pressed last
  const roots = Object.fromEntries(both.accounts.map((a) => [a.id, a.roots]));
  assert.deepEqual(roots, {
    google: BOTH, apple: BOTH, microsoft: [], github: BOTH, "1password": BOTH, slack: [], bank: ["phone"],
  });
  // the quick result says the same, so the pen can start before the full one is here
  const quick = createModel(openMemory().run).quick({ services: DEFAULT_SERVICES, lost: BOTH, answers: {}, have: [], picked: null });
  assert.deepEqual(pulls(quick), pulls(both));
});

test("the pull: what took an account down is closed itself and one step nearer the lost thing, in every scene", () => {
  const scenes = [
    { lost: ["phone"] }, { lost: ["computer"] }, { lost: BOTH },
    { lost: BOTH, have: ["seckey"] }, { lost: BOTH, answers: { inbox: "gmail" } },
  ];
  for (const sc of scenes) {
    const r = show(sc.lost, { answers: sc.answers ?? {}, have: sc.have ?? [] });
    const by = new Map(r.accounts.map((a) => [a.id, a]));
    for (const a of r.accounts) {
      if (a.status === "now") {
        assert.equal(a.by, null, a.id);
        continue;
      }
      assert.ok(a.step >= 1, a.id);
      if (a.by === null) continue;
      if (sc.lost.includes(a.by)) assert.equal(a.step, 1, a.id);
      else {
        assert.notEqual(by.get(a.by).status, "now", `${a.id} by ${a.by}`);
        assert.equal(a.step, by.get(a.by).step + 1, a.id);
      }
      for (const root of a.roots) assert.ok(sc.lost.includes(root), a.id);
    }
  }
});

test("the headline counts up to the number of accounts gone, in the words of the headline", () => {
  const r = show(BOTH);
  assert.equal(r.counting.length, 5);
  assert.equal(r.counting[0], "At worst, you are locked out of one account.");
  assert.equal(r.counting.at(-1), r.headline);
  const ja = show(BOTH, { lang: "ja" });
  assert.deepEqual(ja.counting.slice(0, 2), ["最悪の場合、1つのアカウントに入れなくなります。", "最悪の場合、2つのアカウントに入れなくなります。"]);
  assert.equal(ja.counting.at(-1), ja.headline);
});

// --- the paths behind a pressed tile -------------------------------------------------------------------

test("a tile not open right away shows a row per way in, each ending at something lost or not held, from the why query", () => {
  const { run } = openMemory();
  const m = createModel(run);
  const input = (lost, picked, lang = "en") => ({ services: DEFAULT_SERVICES, lost, answers: {}, have: [], picked, lang });
  const base = m.result(input(BOTH, null));
  const ways = listWays(run);
  const notHeld = new Set(listRoots(run).filter((x) => !x.have).map((x) => x.id));
  assert.ok(base.accounts.every((a) => a.status !== "now"));
  for (const a of base.accounts) {
    const r = m.result(input(BOTH, a.id)).reason;
    assert.ok(r.text.length > 0, a.id); // the one line is still there
    assert.ok(r.rows?.length, a.id);
    const p = r.query.parameters;
    assert.equal(r.query.statement, Q.why);
    assert.deepEqual([p.id, p.fresh, p.allowSlow], [a.id, false, false]);
    const into = ways.filter((w) => w.of === a.id && (w.on || p.extra.includes(w.id)) && !p.off.includes(w.id) && !w.slow);
    const blocked = r.rows.filter((x) => x.state === "blocked");
    assert.deepEqual(blocked.map((x) => x.way), into.map((w) => w.id), a.id);
    for (const row of blocked) {
      assert.equal(row.chain[0].id, row.way);
      assert.equal(row.chain[0].kind, "way");
      const end = row.chain.at(-1);
      assert.equal(end.kind, "item", a.id);
      if (end.end === "lost") assert.ok(BOTH.includes(end.id), end.id);
      else if (end.end === "closed") assert.ok(ways.some((w) => w.of === end.id), `${a.id} ends at ${end.id}`);
      else assert.ok(end.end === "missing" && notHeld.has(end.id), `${a.id} ends at ${end.id}`);
      assert.ok(row.chain.slice(0, -1).every((t) => t.end === null));
    }
    // running the statement shown, with the parameters shown, gives the chains shown (the shortest for each way)
    const first = new Map();
    for (const { chain } of run(r.query.statement, r.query.parameters).rows) {
      if (chain.length > 1 && !first.has(chain[1].id)) first.set(chain[1].id, chain.slice(1).map((s) => s.id));
    }
    for (const row of blocked) assert.deepEqual(row.chain.map((t) => t.id), first.get(row.way), row.way);
    // an account that opens after a wait has one more row, ending at the slow way it opens through
    const later = r.rows.filter((x) => x.state === "later");
    assert.equal(later.length, a.status === "later" ? 1 : 0, a.id);
    for (const row of later) {
      const last = ways.find((w) => w.id === row.chain.at(-1).id);
      assert.ok(last?.slow, a.id);
    }
    assert.equal(r.said, a.status === "later" ? WORDS.en.opensAfterWait(a.name) : WORDS.en.waysStopped(a.name, blocked.length));
  }

  // Slack in Japanese: three ways, each stopped, one of them through Google
  const slack = m.result(input(BOTH, "slack", "ja")).reason;
  assert.equal(slack.said, "Slackに入る方法は3つあります。どれも止まっています。");
  const said = (row) => row.chain.map((t) => (t.kind === "way" ? `[${t.name}]` : t.name + (t.end ? `(${t.end})` : ""))).join(" ");
  assert.deepEqual(slack.rows.map(said), [
    "[スマホでログイン済み] スマホ(lost)",
    "[パソコンでログイン済み] 家のパソコン(lost)",
    "[メールに届くコード(2要素認証なし)] メールの受信箱 [ふだんのメールがGmail(仮定)] Google [パソコンでログイン済み] 家のパソコン(lost)",
  ]);
  assert.ok(slack.rows[2].chain.find((t) => t.id === "google").account);
  // Apple waits for the carrier shop, through its phone number
  const apple = m.result(input(BOTH, "apple")).reason;
  assert.equal(apple.said, "Apple opens only after a wait.");
  assert.deepEqual(apple.rows.at(-1).chain.map((t) => t.id), ["apple/password-sms", "number", apple.rows.at(-1).chain.at(-1).id]);
  assert.equal(apple.rows.at(-1).wait, "a visit to a carrier shop");

  // mail kept somewhere the graph has no way into: the chain ends at the inbox, closed (not "not held")
  const elsewhere = m.result({ ...input(BOTH, "slack", "ja"), answers: { inbox: "other" } }).reason;
  const mail = elsewhere.rows.find((row) => row.way === "slack/email-code").chain.at(-1);
  assert.deepEqual([mail.id, mail.end], ["inbox", "closed"]);

  // an account open right away keeps the one line
  const open = m.result(input(["phone"], "google")).reason;
  assert.ok(open.text.length > 0);
  assert.deepEqual([open.said, open.rows, open.query], [null, null, null]);
});
