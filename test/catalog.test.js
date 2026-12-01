import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BASE, SERVICES, getService } from "../src/catalog/index.js";
import { KINDS, BASES } from "../src/core/schema.js";
import { catalogData } from "../src/core/setup.js";

const baseIds = new Set(BASE.items.map((i) => i.id));
const serviceIds = new Set(SERVICES.map((s) => s.id));
const allWays = [...BASE.ways, ...SERVICES.flatMap((s) => s.ways)];
// Japanese next to ASCII letters or digits with a half-width space in between.
const SPACED = /[぀-ヿ一-鿿] [A-Za-z0-9]|[A-Za-z0-9] [぀-ヿ一-鿿]/;

test("base has the fixed ids", () => {
  assert.deepEqual(
    [...baseIds].sort(),
    ["authapp", "computer", "idcard", "inbox", "notebook", "number", "passwords", "phone", "seckey"],
  );
  assert.deepEqual(
    BASE.ways.map((w) => w.id),
    ["number/sim", "number/carrier-reissue", "authapp/on-phone", "passwords/on-paper"],
  );
});

test("item and way ids are unique across the catalog", () => {
  const items = [...BASE.items.map((i) => i.id), ...SERVICES.flatMap((s) => [s.id, ...s.items.map((i) => i.id)])];
  assert.equal(new Set(items).size, items.length);
  const ways = allWays.map((w) => w.id);
  assert.equal(new Set(ways).size, ways.length);
});

test("way ids start with <of>/ and refs point at known items", () => {
  for (const s of SERVICES) {
    const own = new Set(s.items.map((i) => i.id));
    for (const it of s.items) {
      assert.ok(it.id.startsWith(`${s.id}.`), it.id);
      assert.ok(KINDS.includes(it.kind), it.id);
    }
    for (const w of s.ways) {
      assert.ok(w.id.startsWith(`${w.of}/`), w.id);
      assert.ok(w.of === s.id || baseIds.has(w.of), `${w.id}: of ${w.of}`);
      for (const n of w.needs) {
        assert.ok(baseIds.has(n) || own.has(n) || serviceIds.has(n), `${w.id}: needs ${n}`);
      }
    }
  }
  for (const w of BASE.ways) {
    assert.ok(w.id.startsWith(`${w.of}/`), w.id);
    for (const n of [w.of, ...w.needs]) assert.ok(baseIds.has(n), `${w.id}: ${n}`);
  }
});

test("basis rules: official has evidence, session and typical have no source", () => {
  for (const w of allWays) {
    assert.ok(BASES.includes(w.basis), `${w.id}: basis ${w.basis}`);
    assert.equal(typeof w.on, "boolean", w.id);
    assert.equal(typeof w.slow, "boolean", w.id);
    if (w.basis === "official") {
      assert.match(w.source ?? "", /^https:\/\//, w.id);
      assert.ok(w.source_heading, `${w.id}: source_heading`);
      assert.ok(w.evidence, `${w.id}: evidence`);
      assert.ok(w.claims?.length, `${w.id}: claims`);
    } else {
      assert.equal(w.source, undefined, w.id);
    }
    if (w.basis === "typical") {
      assert.match(w.label, /assumed/, w.id);
      assert.match(w.label_ja, /仮定/, w.id);
    }
    if (!w.slow) assert.equal(w.wait, undefined, `${w.id}: wait without slow`);
  }
});

test("every wait is a short phrase that reads after \"after\"", () => {
  const LONGEST = 40; // web/model.js writes a longer one as "a wait"
  const waits = [
    ...allWays.filter((w) => w.wait).map((w) => [w.id, w.wait]),
    ...SERVICES.filter((s) => s.lastResort?.wait).map((s) => [`${s.id} lastResort`, s.lastResort.wait]),
  ];
  assert.ok(waits.length > 0);
  for (const [id, wait] of waits) {
    assert.ok(wait.length <= LONGEST, `${id}: ${wait}`);
    assert.doesNotMatch(wait, /[;(]/, id);
    assert.doesNotMatch(wait, /^(after|within|typically|response|the )/i, id);
  }
});

test("every wait has a short Japanese wait_ja with no half-width space", () => {
  const waits = [
    ...allWays.filter((w) => w.wait).map((w) => [w.id, w.wait_ja]),
    ...SERVICES.filter((s) => s.lastResort?.wait).map((s) => [`${s.id} lastResort`, s.lastResort.wait_ja]),
  ];
  assert.equal(waits.length, 10);
  for (const [id, ja] of waits) {
    assert.ok(typeof ja === "string" && ja.length > 0, `${id}: wait_ja`);
    assert.ok(ja.length <= 20, `${id}: ${ja}`);
    assert.ok(!ja.includes(" "), `${id}: ${ja}`);
  }
  for (const w of allWays) if (!w.wait) assert.equal(w.wait_ja, undefined, w.id);
});

test("every item and way has Japanese text without spaces next to ASCII", () => {
  const texts = [
    ...BASE.items.map((i) => [i.id, i.name_ja]),
    ...SERVICES.flatMap((s) => [[s.id, s.name_ja], ...s.items.map((i) => [i.id, i.name_ja])]),
    ...allWays.map((w) => [w.id, w.label_ja]),
    ...SERVICES.filter((s) => s.lastResort).map((s) => [`${s.id} lastResort`, s.lastResort.text_ja]),
  ];
  for (const [id, ja] of texts) {
    assert.ok(typeof ja === "string" && ja.length > 0, `${id}: Japanese text`);
    assert.ok(!SPACED.test(ja), `${id}: ${ja}`);
  }
});

test("every way has addable and every root item has have", () => {
  for (const w of allWays) assert.equal(typeof w.addable, "boolean", `${w.id}: addable`);
  const sets = [[], ...SERVICES.map((s) => [s.id]), SERVICES.map((s) => s.id)];
  for (const services of sets) {
    const { items, ways } = catalogData(services);
    const entered = new Set(ways.map((w) => w.of));
    for (const it of items.filter((i) => !entered.has(i.id))) {
      assert.equal(typeof it.have, "boolean", `${it.id} (services: ${services.join(",") || "none"})`);
    }
  }
  const have = new Map([...BASE.items, ...SERVICES.flatMap((s) => s.items)].map((i) => [i.id, i.have]));
  for (const id of ["phone", "computer", "idcard", "google.password", "apple.password", "bitwarden.password", "proton.password", "signal.pin"]) {
    assert.equal(have.get(id), true, id);
  }
  for (const id of [
    "seckey", "notebook", "google.codes", "1password.kit", "slack.admin",
    "dropbox.codes", "bitwarden.code", "bitwarden.contact", "proton.codes",
    "x.codes", "discord.codes", "instagram.codes", "facebook.codes",
  ]) {
    assert.equal(have.get(id), false, id);
  }
});

test("official claims exist in the research files and one of them is on the way's source page", () => {
  const research = new Map();
  const load = (/** @type {string} */ file) => {
    if (!research.has(file)) {
      research.set(file, JSON.parse(readFileSync(new URL(`../research/${file}.json`, import.meta.url), "utf8")));
    }
    return research.get(file);
  };
  const page = (/** @type {string} */ url) => url.split("#")[0];
  for (const w of allWays.filter((x) => x.basis === "official")) {
    const claims = w.claims.map((ref) => {
      const m = /^([a-z0-9-]+)#(\d+)$/.exec(ref);
      assert.ok(m, `${w.id}: claim ref ${ref}`);
      const claim = load(m[1]).claims[Number(m[2])];
      assert.ok(claim, `${w.id}: ${ref} is not in research/${m[1]}.json`);
      return claim;
    });
    assert.ok(
      claims.some((c) => page(c.url) === page(w.source)),
      `${w.id}: source ${w.source} is not the page of any of ${w.claims.join(", ")}`,
    );
  }
});

test("services carry checked dates and last resorts in the right shape", () => {
  for (const s of SERVICES) {
    assert.ok(s.checked === null || /^\d{4}-\d{2}-\d{2}$/.test(s.checked), s.id);
    if (s.lastResort) {
      assert.match(s.lastResort.source, /^https:\/\//, s.id);
      assert.ok(s.lastResort.text && s.lastResort.heading, s.id);
    }
    const typicalOnly = s.ways.every((w) => w.basis === "typical");
    assert.equal(s.checked === null, typicalOnly, `${s.id}: checked is null only for typical-only services`);
  }
  assert.equal(getService("github").id, "github");
  assert.throws(() => getService("nope"), /Unknown service/);
});
