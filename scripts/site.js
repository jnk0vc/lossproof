// Copy the browser dependencies into vendor/ and build dist/, a folder any static host can serve as is.
// Static hosts drop folders named node_modules, so web/ reads vendor/ both locally and when deployed.
//   node scripts/site.js
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const modules = join(root, "node_modules");
const vendor = join(root, "vendor");
const dist = join(root, "dist");

/** [source under node_modules, target under vendor] */
const files = [
  ["three/build/three.module.js", "three/three.module.js"],
  ["three/build/three.core.js", "three/three.core.js"],
  ["three/examples/jsm/renderers/CSS3DRenderer.js", "three/addons/renderers/CSS3DRenderer.js"],
  ["three/LICENSE", "three/LICENSE"],
  ["@relate/relate-wasm/relate.js", "relate-wasm/relate.js"],
  ["@relate/relate-wasm/relate_bg.wasm", "relate-wasm/relate_bg.wasm"],
  ["@relate/relate-wasm/snippets", "relate-wasm/snippets"],
];
const packages = ["three", "@relate/relate-wasm"];

/** @param {string} path */
function need(path) {
  if (!existsSync(path)) {
    console.error(`site: missing ${relative(root, path)} (run npm install)`);
    process.exit(1);
  }
  return path;
}

/** @param {string} from @param {string} to */
function copy(from, to) {
  cpSync(need(from), to, { recursive: true, filter: (src) => basename(src) !== ".DS_Store" });
}

rmSync(vendor, { recursive: true, force: true });
for (const [from, to] of files) copy(join(modules, from), join(vendor, to));
const notice = packages.map((name) => {
  const pkg = JSON.parse(readFileSync(need(join(modules, name, "package.json")), "utf8"));
  return `${pkg.name} ${pkg.version} (${pkg.license})`;
});
writeFileSync(join(vendor, "NOTICE.txt"), `Third-party packages copied into this folder:\n${notice.join("\n")}\n`);

rmSync(dist, { recursive: true, force: true });
for (const dir of ["web", "src", "vendor"]) copy(join(root, dir), join(dist, dir));
mkdirSync(dist, { recursive: true });
writeFileSync(
  join(dist, "index.html"),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=web/">
<title>Lossproof</title>
</head>
<body>
<a href="web/">Open Lossproof</a>
</body>
</html>
`,
);

/** @param {string} dir @returns {number[]} sizes of the files under dir */
function sizes(dir) {
  return readdirSync(dir, { recursive: true })
    .map((name) => statSync(join(dir, String(name))))
    .filter((s) => s.isFile())
    .map((s) => s.size);
}
const all = sizes(dist);
console.log(`site: dist/ ${all.length} files, ${all.reduce((a, b) => a + b, 0)} bytes`);
