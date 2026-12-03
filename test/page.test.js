import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { openMemory } from "../src/engine/wasm-node.js";
import { BASE, SERVICES } from "../src/catalog/index.js";
import { createModel, DEFAULT_SERVICES } from "../web/model.js";
import { WORDS, LANGS } from "../web/words.js";
import { latestResultOnly } from "../web/latest.js";
import { FACES, linkOf } from "../scripts/fonts.js";
import { questionsFor } from "../src/core/whatif.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "web/index.html"), "utf8");

// --- the words written in web/index.html -----------------------------------------------------------------

/** id in web/index.html -> key in WORDS */
const FIXED = {
  "change-accounts": "changeAccounts",
  "change-answers": "changeAnswers",
  "save-agent": "saveAgent",
  "picker-title": "pickTitle",
  done: "done",
  foot: "foot",
};
/** The text of each <span lang> inside the element with this id, <wbr> kept. */
function spans(id) {
  const inner = new RegExp(`id="${id}"[^>]*>([\\s\\S]*?)</(?:button|h2|p)>`).exec(html)?.[1];
  assert.ok(inner, id);
  return Object.fromEntries([...inner.matchAll(/<span lang="(\w+)">([\s\S]*?)<\/span>/g)].map((m) => [m[1], m[2]]));
}

test("the words written in the page are those of WORDS, in both languages", () => {
  for (const [id, key] of Object.entries(FIXED)) {
    const s = spans(id);
    assert.deepEqual(Object.keys(s).sort(), [...LANGS].sort(), id);
    for (const lang of LANGS) assert.equal(s[lang].replaceAll("<wbr>", ""), WORDS[lang][key], `${id} ${lang}`);
  }
  // the switch shows the other language, written in it: 日本語 on the English page
  const s = spans("lang");
  assert.equal(s.ja, WORDS.en.switchTo);
  assert.equal(s.en, WORDS.ja.switchTo);
  // nothing else in the body is written per language
  const body = html.slice(html.indexOf("<body>"));
  assert.equal([...body.matchAll(/ lang="/g)].length, 2 * (Object.keys(FIXED).length + 1));
});

test("the Japanese words in the page break where BudouX breaks them", async () => {
  const { Parser } = await import(pathToFileURL(join(root, "vendor/budoux/parser.js")).href);
  const { model } = await import(pathToFileURL(join(root, "vendor/budoux/ja.js")).href);
  const parser = new Parser(model);
  for (const [id, key] of Object.entries(FIXED)) {
    assert.equal(spans(id).ja, parser.parse(WORDS.ja[key]).join("<wbr>"), id);
  }
});

test("every word the page and the model read is in WORDS", () => {
  const keys = new Set(Object.keys(WORDS.en));
  for (const [file, pattern] of [["web/main.js", /(?:words\(\)|\bw)\.(\w+)/g], ["web/model.js", /\bW\.(\w+)/g]]) {
    const used = [...readFileSync(join(root, file), "utf8").matchAll(pattern)].map((m) => m[1]);
    assert.ok(used.length > 5, file);
    assert.deepEqual([...new Set(used)].filter((k) => !keys.has(k)), [], file);
  }
});

test("the words for the paths behind a tile, in both languages", () => {
  const [en, ja] = [WORDS.en, WORDS.ja];
  assert.equal(en.waysStopped("Slack", 3), "There are three ways into Slack. All of them are stopped.");
  assert.equal(ja.waysStopped("Slack", 3), "Slackに入る方法は3つあります。どれも止まっています。");
  assert.equal(en.waysStopped("Slack", 1), "There is one way into Slack, and it is stopped.");
  assert.equal(ja.waysStopped("Slack", 1), "Slackに入る方法は1つで、止まっています。");
  assert.equal(en.opensAfterWait("Slack"), "Slack opens only after a wait.");
  assert.equal(ja.opensAfterWait("Slack"), "Slackは待てば入れます。");
  assert.equal(en.ended("Phone", en.lostEnd), "Phone (lost)");
  assert.equal(ja.ended("スマホ", ja.lostEnd), "スマホ(紛失)");
  assert.equal(en.ended("Security key", en.missingEnd), "Security key (not set up)");
  assert.equal(ja.ended("セキュリティキー", ja.missingEnd), "セキュリティキー(持っていない)");
  assert.equal(en.arrows, 'Each arrow means "needs".');
  assert.equal(ja.arrows, "矢印は「これが要る」の意味です。");
  assert.deepEqual([en.showQuery, en.hideQuery], ["Show the query behind this", "Hide the query"]);
  assert.deepEqual([ja.showQuery, ja.hideQuery], ["この答えを出した問い合わせを見る", "問い合わせを閉じる"]);
  assert.equal(en.queryNote, "One Cypher statement on Relate. An AI agent can run the same statement over MCP.");
  assert.equal(ja.queryNote, "Relateへの問い合わせ1文です。AIエージェントも、MCPから同じ文を実行できます。");
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ja).sort(), "the same words in both");
});

// --- the language, decided before anything is drawn ------------------------------------------------------

const langScript = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
const storeKey = /const STORE_KEY = '([^']+)'/.exec(readFileSync(join(root, "web/main.js"), "utf8"))?.[1];

/** What the script in <head> does: the language it sets, and how often it puts the Japanese faces in. */
function headFor({ search = "", saved = null, broken = false, language }) {
  const documentElement = {};
  const window = {};
  let kept = { content: { cloneNode: () => "ja faces" }, remove: () => { kept = null; } };
  const added = [];
  runInNewContext(langScript, {
    URLSearchParams,
    window,
    location: { search },
    navigator: { language },
    document: { documentElement, getElementById: () => kept, head: { appendChild: (x) => added.push(x) } },
    localStorage: {
      getItem: (key) => {
        if (broken) throw new Error("storage blocked");
        return key === storeKey ? saved : null;
      },
    },
  });
  return { lang: documentElement.lang, added, fonts: window.lossproofFonts };
}
const langFor = (/** @type {Parameters<typeof headFor>[0]} */ args) => headFor(args).lang;

test("the script in <head> picks the language as web/main.js saves it: the URL, the saved one, the browser's", () => {
  assert.ok(langScript && langScript.includes(`'${storeKey}'`), "the same key as web/main.js");
  assert.ok(html.indexOf("<script>") < html.indexOf("<style>"), "before the CSS");
  for (const lang of LANGS) assert.equal(langFor({ search: `?lang=${lang}`, language: "fr" }), lang);
  assert.equal(langFor({ search: "?lang=ja", saved: '{"lang":"en"}', language: "en-US" }), "ja");
  assert.equal(langFor({ saved: '{"lang":"ja","services":[]}', language: "en-US" }), "ja");
  assert.equal(langFor({ saved: '{"lang":"en"}', language: "ja-JP" }), "en");
  assert.equal(langFor({ search: "?lang=xx", saved: '{"lang":"fr"}', language: "ja-JP" }), "ja");
  assert.equal(langFor({ saved: "{broken", language: "ja" }), "ja");
  assert.equal(langFor({ saved: "null", language: "en-GB" }), "en");
  assert.equal(langFor({ broken: true, language: "ja-JP" }), "ja");
  assert.equal(langFor({ broken: true, language: undefined }), "en");
});

test("the Japanese faces are put in only for Japanese, and once", () => {
  assert.ok(/<template id="ja-fonts">[\s\S]*Zen\+Kaku\+Gothic\+New[\s\S]*Yusei\+Magic[\s\S]*<\/template>/.test(html), "both faces wait in the template");
  assert.ok(html.indexOf('<template id="ja-fonts">') < html.indexOf("<script>"), "the template comes before the script that reads it");
  assert.ok(!/Zen\+Kaku|Yusei\+Magic/.test(html.replace(/<template id="ja-fonts">[\s\S]*?<\/template>/, "")), "no Japanese face outside it");
  const en = headFor({ language: "en-US" });
  assert.deepEqual(en.added, []);
  en.fonts("ja"); // switched to Japanese later
  en.fonts("ja");
  assert.deepEqual(en.added, ["ja faces"]);
  const ja = headFor({ language: "ja-JP" });
  assert.deepEqual(ja.added, ["ja faces"]);
  ja.fonts("en");
  ja.fonts("ja");
  assert.deepEqual(ja.added, ["ja faces"]);
});

// --- the Japanese hand font holds every character the hand writes ----------------------------------------

test("every character the Japanese hand writes, but the digits, is in the font's text=", () => {
  const text = /family=Yusei\+Magic[^"]*&text=([^&"]*)/.exec(html)?.[1];
  assert.ok(text, "a Yusei Magic link with text=");
  const font = new Set(decodeURIComponent(text));
  const W = WORDS.ja;
  const written = [W.lostMark];
  for (let n = 0; n <= 30; n += 1) written.push(W.keyNote(n), W.keyWarn(n));
  const waits = [...BASE.ways, ...SERVICES.flatMap((s) => s.ways)].map((w) => w.wait_ja).filter(Boolean);
  for (const wait of waits) written.push(W.waitNote(wait), W.backAfter(wait));
  // and what the page is given to write in the hand, over every service
  const model = createModel(openMemory().run);
  for (const services of [DEFAULT_SERVICES, SERVICES.map((s) => s.id)]) {
    for (const lost of [["phone"], ["computer"], ["phone", "computer"]]) {
      const r = model.quick({ services, lost, answers: {}, skipped: [], trying: null, picked: null, lang: "ja" });
      for (const t of r.things) written.push(t.note ?? "", t.wait ?? "");
      for (const a of r.accounts) written.push(a.note ?? "", a.keystone ?? "");
    }
  }
  const missing = [...new Set(written.join("").replace(/[\s0-9]/g, ""))].filter((c) => !font.has(c));
  assert.deepEqual(missing, [], "run npm run fonts");
});

test("every Japanese character the page can show is in the text face's text=, and the page is up to date", () => {
  for (const [family, chars] of FACES) {
    const text = linkOf(family).exec(html)?.[2];
    assert.ok(text, `a ${family} link with text=`);
    assert.equal(decodeURIComponent(text), chars(), `${family}: run npm run fonts`);
  }
  const font = new Set(decodeURIComponent(linkOf("Zen+Kaku+Gothic+New").exec(html)[2]));
  // gathered another way than scripts/fonts.js does: every *_ja value of the catalog, every Japanese word
  // and the Japanese words written into the page
  const shown = [];
  const walk = (/** @type {unknown} */ v, key = "") => {
    if (typeof v === "string") {
      if (key.endsWith("_ja")) shown.push(v);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(BASE);
  walk(SERVICES);
  for (const services of [DEFAULT_SERVICES, SERVICES.map((s) => s.id)]) walk(questionsFor(services));
  // every word, and every sentence at counts that give each counter word and both branches
  const say = (/** @type {unknown} */ w) => {
    if (typeof w === "string") shown.push(w);
    else if (typeof w === "function") {
      for (const n of [1, 10]) for (const flag of [true, false]) shown.push(String(w(n, flag ? n : [], "")), String(w(n, flag ? ["x"] : n, "x")));
    } else Object.values(/** @type {object} */ (w)).forEach(say);
  };
  say(WORDS.ja);
  for (const m of html.matchAll(/<span lang="ja">([\s\S]*?)<\/span>/g)) shown.push(m[1].replace(/<[^>]*>/g, ""));
  const missing = [...new Set(shown.join("").replace(/[\u0000-\u007f]/g, ""))].filter((c) => !font.has(c));
  assert.deepEqual(missing, [], "run npm run fonts");
});

// --- the worker works out only the last full result waiting ----------------------------------------------

test("three results sent at once: only the last is worked out, the first two are replaced", async () => {
  const worked = [];
  const replaced = [];
  const receive = latestResultOnly(async (r) => worked.push(r.id), (r) => replaced.push(r.id));
  for (const id of [1, 2, 3]) receive({ id, type: "result" });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(worked, [3]);
  assert.deepEqual(replaced, [1, 2]);
});

test("results sent while one is worked out: only the last of them follows; other requests all run, in order", async () => {
  const worked = [];
  const replaced = [];
  let receive;
  const receiveLater = [];
  receive = latestResultOnly(async (r) => {
    worked.push(r.id);
    if (r.id === 2) for (const next of receiveLater) receive(next); // sent while 2 is worked out
    await new Promise((resolve) => setTimeout(resolve, 5));
  }, (r) => replaced.push(r.id));
  receiveLater.push({ id: 3, type: "result" }, { id: 4, type: "export" }, { id: 5, type: "result" }, { id: 6, type: "result" });
  receive({ id: 1, type: "open" });
  receive({ id: 2, type: "result" });
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.deepEqual(worked, [1, 2, 4, 6]);
  assert.deepEqual(replaced, [3, 5]);
});
