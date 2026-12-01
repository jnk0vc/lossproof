// Things a person holds, and shared "link" items that services add ways into.
// Ways here are typical setups (assumptions), not taken from a specific official page, with one exception:
// getting the phone number back from the carrier comes from research/carriers.json (checked 2026-12-01).
// Three carriers say plainly that a lost SIM is reissued at a shop with identity documents (au also asks for a
// seal, which is not modelled). The others read work differently; see that file.

const DOCOMO_LOST = "https://www.docomo.ne.jp/support/discontinuance/";

/** @typedef {import('../core/schema.js').Item} Item */

/**
 * @typedef {object} CatalogWay
 * @property {string} id
 * @property {string} of
 * @property {string} label
 * @property {string} label_ja
 * @property {string[]} needs
 * @property {boolean} on        default for a new way
 * @property {boolean} slow
 * @property {'official'|'session'|'typical'} basis
 * @property {string} [source]
 * @property {string} [source_heading]
 * @property {string} [evidence]
 * @property {string} [wait]    how long, as a short phrase that reads after "after"; details go in evidence
 * @property {string} [wait_ja] the same wait in Japanese (「〜のあと」「〜後」)
 * @property {string[]} [claims]  research claim refs ("<file>#<index>"), not stored in the graph
 */

// `have` is set on items that are or can become roots. The inbox has no way in until an email service
// is chosen; it is not counted as held then, so nothing opens through an unknown inbox.
/** @type {Item[]} */
export const items = [
  { id: "phone", kind: "device", name: "Phone", name_ja: "スマホ", have: true },
  { id: "computer", kind: "device", name: "Computer at home", name_ja: "家のパソコン", have: true },
  { id: "seckey", kind: "device", name: "Security key", name_ja: "セキュリティキー", have: false },
  { id: "idcard", kind: "object", name: "Photo ID", name_ja: "顔写真つきの身分証", have: true },
  { id: "notebook", kind: "object", name: "Password notebook", name_ja: "パスワードを書いたノート", have: false },
  { id: "number", kind: "factor", name: "Phone number (SMS and calls)", name_ja: "電話番号(SMSと電話)" },
  { id: "authapp", kind: "factor", name: "Authenticator app", name_ja: "認証アプリ" },
  { id: "passwords", kind: "factor", name: "Your saved passwords", name_ja: "保存したパスワード" },
  { id: "inbox", kind: "factor", name: "Your main email inbox", name_ja: "ふだんのメールの受信箱", have: false },
];

/** @type {CatalogWay[]} */
export const ways = [
  {
    id: "number/sim", of: "number", needs: ["phone"], on: true, slow: false, basis: "typical", addable: false,
    label: "SIM in your phone (assumed)", label_ja: "スマホのSIM(仮定)",
  },
  {
    id: "number/carrier-reissue", of: "number", needs: ["idcard"], on: true, slow: true, basis: "official", addable: false,
    label: "Carrier reissues your SIM at a shop, with photo ID (read for NTT Docomo, au and SoftBank; differs by carrier)",
    label_ja: "携帯会社の店で、本人確認書類を見せてSIMを再発行する(ドコモ・au・ソフトバンクで確認。会社ごとに違う)",
    wait: "a visit to a carrier shop",
    wait_ja: "携帯会社の店に行ったあと",
    source: DOCOMO_LOST, source_heading: "電話機の紛失・盗難などによるサービスの一時利用中断・再開",
    evidence: "NTT Docomo says that reissuing the UIM card when you resume service after a loss needs a visit to a docomo Shop with the contract holder's identity documents. au and SoftBank each say a lost SIM card is reissued at a shop with identity documents. All three charge 4,950 yen.",
    claims: ["carriers#0", "carriers#1", "carriers#3", "carriers#4", "carriers#10", "carriers#11"],
  },
  {
    id: "authapp/on-phone", of: "authapp", needs: ["phone"], on: true, slow: false, basis: "typical", addable: false,
    label: "App on your phone (assumed)", label_ja: "スマホのアプリ(仮定)",
  },
  {
    id: "passwords/on-paper", of: "passwords", needs: ["notebook"], on: false, slow: false, basis: "typical", addable: false,
    label: "Written in a notebook (assumed)", label_ja: "ノートに書いてある(仮定)",
  },
];
