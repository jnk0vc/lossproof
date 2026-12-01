import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
execFileSync(process.execPath, [join(root, "scripts/site.js")], { stdio: "pipe" });

test("dist has the page, the worker and the vendored dependencies", () => {
  for (const file of [
    "index.html",
    "web/index.html",
    "web/worker.js",
    "web/logos.js",
    "vendor/relate-wasm/relate.js",
    "vendor/relate-wasm/relate_bg.wasm",
    "vendor/budoux/parser.js",
    "vendor/budoux/ja.js",
  ]) {
    assert.ok(existsSync(join(dist, file)), file);
  }
});

test("the BudouX files work on their own and are named in NOTICE", async () => {
  const { Parser } = await import(pathToFileURL(join(dist, "vendor/budoux/parser.js")).href);
  const { model } = await import(pathToFileURL(join(dist, "vendor/budoux/ja.js")).href);
  assert.ok(new Parser(model).parse("どのアカウントにも入れます。").length > 1);
  assert.match(readFileSync(join(dist, "vendor/NOTICE.txt"), "utf8"), /^budoux \S+ \(Apache-2\.0\)$/m);
});

test("every import map target exists inside dist", () => {
  const html = readFileSync(join(dist, "web/index.html"), "utf8");
  const json = html.match(/<script type="importmap">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(json, "import map");
  const targets = Object.values(JSON.parse(json).imports);
  assert.ok(targets.length > 0);
  for (const target of targets) {
    const path = resolve(dist, "web", target);
    assert.ok(path.startsWith(dist + "/"), `${target} stays in dist`);
    assert.ok(existsSync(path), `${target} exists`);
  }
});

test("web and src in dist never mention node_modules", () => {
  for (const dir of ["web", "src"]) {
    for (const name of readdirSync(join(dist, dir), { recursive: true })) {
      const path = join(dist, dir, String(name));
      if (!statSync(path).isFile()) continue;
      assert.ok(!readFileSync(path, "utf8").includes("node_modules"), `${dir}/${name}`);
    }
  }
});

test("the snippets relate.js imports are in dist", () => {
  const dir = join(dist, "vendor/relate-wasm");
  const specs = [...readFileSync(join(dir, "relate.js"), "utf8").matchAll(/from '(\.\/snippets\/[^']+)'/g)];
  assert.ok(specs.length > 0, "relate.js imports a snippet");
  for (const [, spec] of specs) assert.ok(existsSync(join(dir, spec)), spec);
});
