// A fictional person for the demo. It is not any real person's setup.
// Real services come from the catalog; `on` lists only the choices that differ from the catalog defaults,
// and `have` is left at the catalog defaults (no backup codes, keys, kits or helpers prepared).
// Story: main email is Gmail, passwords are saved in 1Password, Google's second step is the authenticator app
// only (Google Authenticator, synced to the Google Account), and GitHub uses the authenticator app.

// Roots the person has with the catalog defaults (defaultHeld after sync).
const HELD = [
  "1password.password", "apple.password", "computer", "google.password", "idcard", "microsoft.password", "phone",
];

const without = (/** @type {string[]} */ ...gone) => HELD.filter((id) => !gone.includes(id));

export const demo = Object.freeze({
  services: ["google", "apple", "microsoft", "github", "1password", "slack", "bank"],
  on: {
    "inbox/gmail": true,
    "passwords/in-1password": true,
    "google/password-sms": false,
    "google/password-authapp": true,
    "authapp/google-sync": true,
  },
  // Roots at hand in each scene: what the person has, minus the lost devices.
  scenes: {
    all: HELD,
    noPhone: without("phone"),
    travelNoDevices: without("phone", "computer"),
  },
});
