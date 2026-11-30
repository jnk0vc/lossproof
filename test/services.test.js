// Behaviour of the services added on 2026-11-20. Expected statuses are worked out by hand from the catalog tables.
import { test } from "node:test";
import assert from "node:assert/strict";
import { openMemory } from "../src/engine/wasm-node.js";
import { defaultHeld } from "../src/core/store.js";
import { syncCatalog, applyChoices } from "../src/core/setup.js";
import { assess } from "../src/core/cascade.js";

/** @param {string[]} services @param {Record<string, boolean>} [on] */
function setup(services, on = {}) {
  const { run } = openMemory();
  syncCatalog(run, { services });
  applyChoices(run, { on });
  return run;
}

/** Status of each id in a scene where `drop` is taken out of the default held roots. */
function status(run, { drop = [], extra = [] } = {}) {
  const held = defaultHeld(run).filter((id) => !drop.includes(id));
  return new Map(assess(run, { held, extra }).items.map((i) => [i.id, i.status]));
}

const NO_DEVICES = ["phone", "computer"];

test("telegram: phone opens it now; without devices it waits for the carrier to move the number", () => {
  const run = setup(["telegram"]);
  assert.equal(status(run).get("telegram"), "now");
  assert.equal(status(run, { drop: NO_DEVICES }).get("telegram"), "later");
});

test("aws with Gmail: reset email + phone authenticator now; without devices email and number checks later", () => {
  const run = setup(["google", "aws"], { "inbox/gmail": true });
  assert.equal(status(run).get("aws"), "now");
  assert.equal(status(run, { drop: NO_DEVICES }).get("aws"), "later");
});

test("line with Apple: no way in without devices until the Apple passkey way is added", () => {
  const run = setup(["apple", "line"]);
  assert.equal(status(run, { drop: NO_DEVICES }).get("line"), "never");
  assert.equal(status(run, { drop: NO_DEVICES, extra: ["line/passkey-apple"] }).get("line"), "later");
});

test("proton mail and bitwarden passwords: both open now from what you know", () => {
  const run = setup(["proton", "bitwarden"], { "inbox/proton": true, "passwords/in-bitwarden": true });
  const s = status(run, { drop: NO_DEVICES });
  assert.equal(s.get("proton"), "now");
  assert.equal(s.get("bitwarden"), "now");
  assert.equal(s.get("passwords"), "now");
});

test("dropbox: the desktop app keeps it open; without any device there is no way in", () => {
  const run = setup(["dropbox"]);
  assert.equal(status(run, { drop: ["phone"] }).get("dropbox"), "now");
  assert.equal(status(run, { drop: NO_DEVICES }).get("dropbox"), "never");
});

test("whatsapp: phone opens it now; without devices it waits for the carrier to move the number", () => {
  const run = setup(["whatsapp"]);
  assert.equal(status(run).get("whatsapp"), "now");
  assert.equal(status(run, { drop: NO_DEVICES }).get("whatsapp"), "later");
});

test("signal with registration lock: number + PIN opens it later without devices", () => {
  const run = setup(["signal"], { "signal/sms": false, "signal/sms-pin": true });
  assert.equal(status(run, { drop: NO_DEVICES }).get("signal"), "later");
});

test("discord: no way in without devices alone; with Gmail the reset email opens it later", () => {
  assert.equal(status(setup(["discord"]), { drop: NO_DEVICES }).get("discord"), "never");
  const run = setup(["google", "discord"], { "inbox/gmail": true });
  assert.equal(status(run, { drop: NO_DEVICES }).get("discord"), "later");
});

test("paypal: a remembered computer needs saved passwords, so without the phone it waits for the number", () => {
  const run = setup(["paypal"]);
  assert.equal(status(run, { drop: ["phone"] }).get("paypal"), "later");
  assert.equal(status(run).get("paypal"), "now");
});

test("facebook: phone opens it now; without devices there is no way in", () => {
  const run = setup(["facebook"]);
  assert.equal(status(run, { drop: NO_DEVICES }).get("facebook"), "never");
  assert.equal(status(run).get("facebook"), "now");
});

test("instagram: Bitwarden passwords open it now; with only the WhatsApp code way it waits for WhatsApp", () => {
  const on = { "inbox/proton": true, "passwords/in-bitwarden": true };
  const services = ["proton", "bitwarden", "whatsapp", "instagram"];
  assert.equal(status(setup(services, on), { drop: NO_DEVICES }).get("instagram"), "now");
  const run = setup(services, {
    ...on, "instagram/password": false, "instagram/link-email": false, "instagram/password-whatsapp": true,
  });
  assert.equal(status(run, { drop: NO_DEVICES }).get("instagram"), "later");
});

test("x with Gmail: without devices the reset email opens it later", () => {
  const run = setup(["google", "x"], { "inbox/gmail": true });
  assert.equal(status(run, { drop: NO_DEVICES }).get("x"), "later");
});
