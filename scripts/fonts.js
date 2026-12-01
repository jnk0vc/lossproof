// Narrow the two Japanese faces in web/index.html to the characters the page can show (Google Fonts text=).
// - Zen Kaku Gothic New (the text): every non-ASCII character in the files Japanese words come from.
// - Yusei Magic (the hand): the Japanese notes of web/words.js and each wait of the catalog. Digits are left
//   out: the page draws them in the English hand (web/main.js).
//   node scripts/fonts.js
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BASE, SERVICES } from "../src/catalog/index.js";
import { WORDS } from "../web/words.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const page = join(root, "web/index.html");
const sorted = (/** @type {string} */ text) => [...new Set(text)].sort().join("");

/** Every character the text face may have to draw. */
export function textChars() {
  const services = readdirSync(join(root, "src/catalog/services")).map((f) => `src/catalog/services/${f}`);
  const files = ["web/words.js", "web/index.html", "src/catalog/base.js", "src/catalog/questions.js", ...services];
  const all = files.map((f) => readFileSync(join(root, f), "utf8")).join("");
  return sorted(all.replace(/[\u0000-\u007f]/g, ""));
}

/** Every character the hand writes, but the digits. */
export function handChars() {
  const W = WORDS.ja;
  const waits = [...BASE.ways, ...SERVICES.flatMap((s) => s.ways)].map((w) => w.wait_ja)
    .concat(SERVICES.map((s) => s.lastResort?.wait_ja))
    .filter(Boolean);
  // the notes in the hand (.hand in web/main.js), at counts that give every counter word
  const counts = [1, 10];
  const hand = [
    W.lostMark,
    ...counts.flatMap((n) => [W.keyNote(n), W.keyWarn(n)]),
    ...waits.flatMap((wait) => [W.waitNote(wait), W.backAfter(wait)]),
  ].join("");
  return sorted(hand.replace(/[\s0-9]/g, ""));
}

/** [family as the link writes it, its characters] */
export const FACES = [
  ["Zen+Kaku+Gothic+New", textChars],
  ["Yusei+Magic", handChars],
];

/** The link of a face in the page: everything up to text=, and the text. @param {string} family */
export const linkOf = (family) => new RegExp(`(family=${family.replace(/\+/g, "\\+")}[^"]*&text=)([^&"]*)`);

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let html = readFileSync(page, "utf8");
  for (const [family, chars] of FACES) {
    const link = linkOf(family);
    if (!link.test(html)) {
      console.error(`fonts: no ${family} link with text= in web/index.html`);
      process.exit(1);
    }
    const text = chars();
    html = html.replace(link, `$1${encodeURIComponent(text)}`);
    console.log(`fonts: ${family.replace(/\+/g, " ")} narrowed to ${[...text].length} characters`);
  }
  writeFileSync(page, html);
}
