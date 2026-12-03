// Marks answer files against the key of one set.
//   node eval/score.js <small|large> <answers.json> [more.json ...]
// An answer file is {"q1": ["id", ...], ..., "q10": "unknown"}. A list is right when it holds the same ids as
// the key (order does not matter; a single id without brackets counts as a list of one); "unknown" is right
// only where the key says so.
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const [set, ...files] = process.argv.slice(2);
if (!["small", "large"].includes(set) || !files.length) {
  console.error("Usage: node eval/score.js <small|large> <answers.json> [more.json ...]");
  process.exit(2);
}
const key = JSON.parse(readFileSync(new URL(`./${set}/key.json`, import.meta.url), "utf8"));

const same = (/** @type {unknown} */ got, /** @type {string[] | "unknown"} */ want) => {
  if (want === "unknown") return got === "unknown";
  if (typeof got === "string" && got !== "unknown") got = [got];
  if (!Array.isArray(got)) return false;
  const a = [...new Set(got.map(String))].sort();
  const b = [...want].sort();
  return a.length === b.length && a.every((id, k) => id === b[k]);
};

for (const file of files) {
  let answers;
  try {
    answers = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    console.error(`${file}: cannot read (${e instanceof Error ? e.message : e})`);
    process.exitCode = 1;
    continue;
  }
  const marks = Object.keys(key).map((id) => ({ id, ok: same(answers[id], key[id]) }));
  const right = marks.filter((m) => m.ok).length;
  console.log(`${basename(file)}: ${right}/${marks.length}  ${marks.map((m) => `${m.id}${m.ok ? "+" : "-"}`).join(" ")}`);
  for (const m of marks.filter((x) => !x.ok)) {
    console.log(`  ${m.id}: got ${JSON.stringify(answers[m.id] ?? null)}, key ${JSON.stringify(key[m.id])}`);
  }
}
