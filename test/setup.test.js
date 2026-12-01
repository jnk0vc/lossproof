import { test } from "node:test";
import assert from "node:assert/strict";
import { openMemory } from "../src/engine/wasm-node.js";
import { dump, listItems, listWays, setWayOn, setHave, defaultHeld, listRoots } from "../src/core/store.js";
import { syncCatalog, selectedServices, applyChoices } from "../src/core/setup.js";
import { getService, serviceIds } from "../src/catalog/index.js";
import { cascade, cascadeOneShot } from "../src/core/cascade.js";

const fresh = () => openMemory().run;
const wayIds = (run) => new Set(listWays(run).map((w) => w.id));
const itemIds = (run) => new Set(listItems(run).map((i) => i.id));

test("syncCatalog twice gives the same dump", () => {
  const run = fresh();
  syncCatalog(run, { services: ["google", "github", "slack"] });
  const once = JSON.stringify(dump(run));
  const r = syncCatalog(run, { services: ["slack", "github", "google"] });
  assert.equal(JSON.stringify(dump(run)), once);
  assert.deepEqual(r.removed, []);
  assert.deepEqual(selectedServices(run), ["github", "google", "slack"]);
});

test("account items carry service, checked and last resort; ways carry basis and evidence", () => {
  const run = fresh();
  syncCatalog(run, { services: ["google", "bank"] });
  const google = listItems(run).find((i) => i.id === "google");
  assert.equal(google.kind, "account");
  assert.equal(google.service, "google");
  assert.equal(google.checked, "2026-11-20");
  assert.equal(google.catalog, true);
  assert.equal(google.last_resort_wait, "3 to 5 business days");
  assert.match(google.last_resort_source, /^https:/);
  const bank = listItems(run).find((i) => i.id === "bank");
  assert.equal(bank.checked, undefined);
  assert.equal(bank.last_resort, undefined);
  const ways = new Map(listWays(run).map((w) => [w.id, w]));
  const sms = ways.get("google/password-sms");
  assert.equal(sms.basis, "official");
  assert.ok(sms.evidence && sms.source_heading && sms.source);
  assert.equal(sms.wait, undefined);
  assert.equal(ways.get("authapp/google-sync").slow, true);
  assert.equal(ways.get("google/on-phone").source, null);
  assert.equal(ways.get("google/on-phone").basis, "session");
  const labels = run("MATCH (i:Item {id: 'notebook'}) RETURN labels(i) AS l").rows[0].l;
  assert.deepEqual(new Set(labels), new Set(["Item", "Object"]));
});

test("removing a service removes its things and keeps the rest", () => {
  const run = fresh();
  syncCatalog(run, { services: ["google", "github", "1password"] });
  const r = syncCatalog(run, { services: ["github", "1password"] });
  const items = itemIds(run);
  const ways = wayIds(run);
  for (const id of ["google", "google.password", "google.codes"]) assert.ok(!items.has(id), id);
  for (const id of ["google/password-sms", "inbox/gmail", "authapp/google-sync"]) assert.ok(!ways.has(id), id);
  for (const id of ["github", "github.codes", "1password", "1password.organizer", "phone", "inbox"]) assert.ok(items.has(id), id);
  assert.ok(ways.has("github/password-codes") && ways.has("passwords/in-1password"));
  assert.ok(r.removed.includes("google") && r.removed.includes("inbox/gmail"));
  const person = run("MATCH (i:Item {id: '1password.organizer'}) RETURN labels(i) AS l").rows[0].l;
  assert.deepEqual(new Set(person), new Set(["Item", "Person"]));
});

test("on changed by the person survives a re-sync", () => {
  const run = fresh();
  syncCatalog(run, { services: ["github"] });
  setWayOn(run, "github/password-codes", true);
  applyChoices(run, { on: { "github/on-phone": false } });
  syncCatalog(run, { services: ["github", "slack"] });
  const on = new Map(listWays(run).map((w) => [w.id, w.on]));
  assert.equal(on.get("github/password-codes"), true);
  assert.equal(on.get("github/on-phone"), false);
  assert.equal(on.get("slack/password-codes"), false);
});

test("defaultHeld follows have, and have survives a re-sync", () => {
  const run = fresh();
  syncCatalog(run, { services: ["github"] });
  assert.deepEqual(defaultHeld(run), ["computer", "idcard", "phone"]);
  assert.deepEqual(listRoots(run).filter((r) => !r.have).map((r) => r.id), ["github.codes", "inbox", "notebook", "seckey"]);
  applyChoices(run, { have: { "github.codes": true } });
  setHave(run, "phone", false);
  syncCatalog(run, { services: ["github", "google"] });
  assert.deepEqual(defaultHeld(run), ["computer", "github.codes", "google.password", "idcard"]);
  assert.throws(() => setHave(run, "google", true), /not a root/);
  assert.throws(() => setHave(run, "ghost", true), /Unknown item/);
  assert.throws(() => applyChoices(run, { have: { "github.codes": "yes" } }), /true or false/);
  assert.throws(() => applyChoices(run, { have: { google: true } }), /Unknown root id/);
});

test("ways that need an unchosen service are skipped, then made when it is added", () => {
  const run = fresh();
  const r1 = syncCatalog(run, { services: ["slack"] });
  assert.ok(r1.skipped.includes("slack/google"));
  assert.ok(r1.skipped.includes("slack/apple"));
  assert.ok(!wayIds(run).has("slack/google"));
  const r2 = syncCatalog(run, { services: ["slack", "google"] });
  assert.ok(!r2.skipped.includes("slack/google"));
  assert.ok(r2.skipped.includes("slack/apple"));
  const w = listWays(run).find((x) => x.id === "slack/google");
  assert.deepEqual(w.needs, ["google"]);
  assert.equal(w.on, getService("slack").ways.find((x) => x.id === "slack/google").on);
});

test("all services sync without skipped ways, and the wave cascade matches the one-statement cascade", () => {
  const run = fresh();
  assert.equal(serviceIds().length, 20);
  const r = syncCatalog(run, { services: serviceIds() });
  assert.deepEqual(r.skipped, []);
  applyChoices(run, {
    on: {
      "inbox/gmail": true, "passwords/in-bitwarden": true, "authapp/google-sync": true,
      "instagram/facebook": true, "instagram/password-whatsapp": true, "x/google": true,
    },
  });
  const held = defaultHeld(run);
  const addable = listWays(run).filter((w) => w.addable).map((w) => w.id);
  const scenes = [
    { held },
    { held: held.filter((id) => id !== "phone") },
    { held: held.filter((id) => id !== "phone" && id !== "computer") },
    { held: ["idcard"] },
    { held: held.filter((id) => id !== "phone" && id !== "computer"), extra: addable },
  ];
  for (const scene of scenes) {
    for (const allowSlow of [false, true]) {
      const waves = [...cascade(run, { ...scene, allowSlow }).open.keys()].sort();
      const oneShot = [...cascadeOneShot(run, { ...scene, allowSlow })].sort();
      assert.deepEqual(oneShot, waves, `${JSON.stringify(scene.held)} extra=${Boolean(scene.extra)} slow=${allowSlow}`);
    }
  }
});

test("applyChoices rejects unknown ids and non-booleans before changing anything", () => {
  const run = fresh();
  syncCatalog(run, { services: ["github"] });
  const before = JSON.stringify(dump(run));
  assert.throws(() => applyChoices(run, { on: { "github/password-codes": true, "nope/x": true } }), /Unknown way id: nope\/x/);
  assert.throws(() => applyChoices(run, { on: { "github/password-codes": "yes" } }), /true or false/);
  assert.equal(JSON.stringify(dump(run)), before);
  assert.throws(() => syncCatalog(run, { services: ["nope"] }), /Unknown service/);
});
