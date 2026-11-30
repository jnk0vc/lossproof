// Questions that span services: built from the services the person chose.
// Service questions live in each service file (`questions`); see the Question type in ./index.js.

/** @typedef {import('./index.js').Question} Question */
/** @typedef {import('./index.js').Service} Service */

// [way id, answer id, label, label_ja], in the order the answers are shown.
const INBOXES = [
  ["inbox/gmail", "gmail", "Gmail", "Gmail"],
  ["inbox/outlook", "outlook", "Outlook", "Outlook"],
  ["inbox/icloud", "icloud", "iCloud Mail", "iCloudメール"],
  ["inbox/proton", "proton", "Proton Mail", "Proton Mail"],
];
const INBOX_DEFAULT = ["gmail", "icloud", "outlook", "proton"];

const MANAGERS = [
  ["passwords/in-1password", "onepassword", "1Password", "1Password"],
  ["passwords/in-bitwarden", "bitwarden", "Bitwarden", "Bitwarden"],
  ["passwords/in-google", "google", "Google Password Manager", "Googleパスワードマネージャー"],
  ["passwords/in-apple", "apple", "iCloud Keychain", "iCloudキーチェーン"],
];
const MANAGER_DEFAULT = ["onepassword", "bitwarden", "google", "apple"];

/** @param {readonly string[][]} table @param {Set<string>} ways */
const optionsFrom = (table, ways) =>
  table.filter(([way]) => ways.has(way)).map(([way, id, label, label_ja]) => ({ id, label, label_ja, on: [way] }));

/** @param {{ id: string }[]} options @param {string[]} order @param {string} fallback */
const firstOf = (options, order, fallback) => order.find((id) => options.some((o) => o.id === id)) ?? fallback;

/**
 * The questions about the main inbox and where passwords are saved, for the chosen services.
 * Answers come from the `inbox/…` and `passwords/…` ways those services bring.
 * @param {readonly Service[]} services the chosen services
 * @returns {Question[]}
 */
export function globalQuestions(services) {
  const ways = new Set(services.flatMap((s) => s.ways.map((w) => w.id)));

  const inbox = [
    ...optionsFrom(INBOXES, ways),
    // Lossproof does not know how you get into another inbox, so this answer uses no way.
    { id: "other", label: "Somewhere else", label_ja: "ほかの所", on: [] },
  ];
  const passwords = [
    ...optionsFrom(MANAGERS, ways),
    { id: "notebook", label: "A notebook", label_ja: "ノート", on: ["passwords/on-paper"], have: ["notebook"] },
  ];
  return [
    {
      id: "inbox",
      text: "Where do your password reset emails arrive?",
      text_ja: "パスワードを再設定するメールはどこに届きますか?",
      default: firstOf(inbox, INBOX_DEFAULT, "other"),
      options: inbox,
    },
    {
      id: "passwords",
      text: "Where are your passwords saved?",
      text_ja: "パスワードはどこに保存していますか?",
      default: firstOf(passwords, MANAGER_DEFAULT, "notebook"),
      options: passwords,
    },
  ];
}
