// A fictional person's setup. It does not describe how any real service recovers accounts.

/** @typedef {import('../../src/core/schema.js').Item} Item */
/** @typedef {import('../../src/core/schema.js').Way} Way */
/** @typedef {import('../../src/core/schema.js').Persona} Persona */

/** @type {(id: string, kind: Item['kind'], name: string, name_ja: string) => Item} */
const I = (id, kind, name, name_ja) => ({ id, kind, name, name_ja });

/** @type {Item[]} */
const ITEMS = [
  I("phone", "device", "Phone", "スマホ"),
  I("laptop", "device", "Laptop", "ノートPC"),
  I("idcard", "object", "Photo ID", "本人確認書類"),
  I("masterpw", "secret", "Password you remember", "覚えているパスワード"),
  { ...I("codes", "object", "Recovery codes on paper", "復旧コードの控え"), have: false },
  { ...I("seckey", "device", "Security key", "セキュリティキー"), have: false },
  I("number", "factor", "Phone number (SMS)", "電話番号(SMS)"),
  I("authapp", "factor", "Authenticator app", "認証アプリ"),
  I("pwm", "account", "Password manager", "パスワード管理"),
  I("mail", "account", "Email", "メール"),
  I("carrier", "account", "Carrier account", "携帯会社のマイページ"),
  I("cloudid", "account", "Phone's cloud ID", "スマホのクラウドID"),
  I("bank", "account", "Bank", "銀行"),
  I("card", "account", "Credit card", "クレジットカード"),
  I("pay", "account", "Mobile payments", "コード決済"),
  I("chat", "account", "Messaging", "メッセージ"),
  I("snsa", "account", "Social A", "SNS A"),
  I("snsb", "account", "Social B", "SNS B"),
  I("shop", "account", "Shopping", "通販"),
  I("flea", "account", "Marketplace", "フリマ"),
  I("gov", "account", "Government portal", "行政のポータル"),
  I("workid", "account", "Work ID", "仕事のID"),
  I("workchat", "account", "Work chat", "仕事のチャット"),
  I("git", "account", "Code hosting", "コード置き場"),
  I("files", "account", "File storage", "ファイル置き場"),
  I("video", "account", "Video streaming", "動画配信"),
  I("music", "account", "Music streaming", "音楽配信"),
  I("insure", "account", "Insurance", "保険"),
  I("power", "account", "Utilities", "電気・ガス"),
  I("transit", "account", "Transit card", "交通系IC"),
  I("photos", "account", "Photo storage", "写真の保管"),
  I("domain", "account", "Domain registrar", "ドメイン管理"),
];

// [of, slug, label, label_ja, needs, slow]
/** @type {[string, string, string, string, string[], boolean?][]} */
const RAW_WAYS = [
  ["number", "sim", "SIM in the phone", "スマホに入っているSIM", ["phone"]],
  ["number", "esim-online", "Reissue eSIM online", "オンラインでeSIMを再発行", ["carrier"]],
  ["number", "sim-store", "Reissue SIM at a store", "店頭でSIMを再発行", ["idcard"], true],
  ["authapp", "phone-app", "Authenticator app on the phone", "スマホの認証アプリ", ["phone"]],
  ["pwm", "laptop-session", "Signed-in laptop", "ログイン済みのPC", ["laptop"]],
  ["pwm", "phone-app", "Phone app", "スマホのアプリ", ["phone"]],
  ["pwm", "password-authapp", "Sign in on a new device", "新しい端末でログイン", ["masterpw", "authapp"]],
  ["pwm", "password-codes", "Sign in with recovery codes", "復旧コードでログイン", ["masterpw", "codes"]],
  ["mail", "laptop-session", "Signed-in laptop", "ログイン済みのPC", ["laptop"]],
  ["mail", "phone-app", "Phone app", "スマホのアプリ", ["phone"]],
  ["mail", "password-sms", "Password and SMS", "パスワードとSMS", ["pwm", "number"]],
  ["mail", "password-authapp", "Password and authenticator app", "パスワードと認証アプリ", ["pwm", "authapp"]],
  ["mail", "password-codes", "Password and recovery codes", "パスワードと復旧コード", ["pwm", "codes"]],
  ["mail", "password-seckey", "Password and security key", "パスワードとセキュリティキー", ["pwm", "seckey"]],
  ["carrier", "email-code", "Code sent by email", "メールに届くコード", ["mail"]],
  ["carrier", "sms-code", "Code sent by SMS", "SMSに届くコード", ["number"]],
  ["cloudid", "trusted-laptop", "Trusted laptop", "信頼済みのPC", ["laptop"]],
  ["cloudid", "password-sms", "Password and SMS", "パスワードとSMS", ["masterpw", "number"]],
  ["bank", "phone-app", "Phone app", "スマホのアプリ", ["phone"]],
  ["bank", "web-sms-otp", "Web with one-time password (SMS)", "Webとワンタイムパスワード(SMS)", ["pwm", "number"]],
  ["card", "web-email-code", "Web with email code", "Webとメールのコード", ["pwm", "mail"]],
  ["pay", "phone-app", "Phone app", "スマホのアプリ", ["phone"]],
  ["pay", "reinstall-sms-cloudid", "Reinstall and restore with SMS and cloud ID", "入れ直してSMSとクラウドIDで復元", ["number", "cloudid"]],
  ["chat", "phone-app", "Phone app", "スマホのアプリ", ["phone"]],
  ["chat", "transfer-number-password", "Transfer with phone number and password", "電話番号とパスワードで引き継ぎ", ["number", "masterpw"]],
  ["snsa", "password-authapp", "Password and authenticator app", "パスワードと認証アプリ", ["pwm", "authapp"]],
  ["snsa", "password-codes", "Password and recovery codes", "パスワードと復旧コード", ["pwm", "codes"]],
  ["snsa", "reset-email-sms", "Reset with email and SMS", "メールとSMSで再設定", ["mail", "number"]],
  ["snsb", "email-login", "Sign in with the email account", "メールのアカウントでログイン", ["mail"]],
  ["shop", "password-email-code", "Password and email code", "パスワードとメールのコード", ["pwm", "mail"]],
  ["flea", "sms-login", "Sign in by SMS", "SMSでログイン", ["number"]],
  ["gov", "phone-id-card", "Read the ID card with the phone", "スマホでカードを読む", ["phone", "idcard"]],
  ["workid", "password-authapp", "Password and authenticator app", "パスワードと認証アプリ", ["pwm", "authapp"]],
  ["workid", "admin-reissue", "Ask an admin to reissue", "管理者に再発行を頼む", ["idcard"], true],
  ["workchat", "work-id-login", "Sign in with the work ID", "仕事のIDでログイン", ["workid"]],
  ["git", "password-authapp", "Password and authenticator app", "パスワードと認証アプリ", ["pwm", "authapp"]],
  ["git", "password-codes", "Password and recovery codes", "パスワードと復旧コード", ["pwm", "codes"]],
  ["git", "password-seckey", "Password and security key", "パスワードとセキュリティキー", ["pwm", "seckey"]],
  ["files", "email-login", "Sign in with the email account", "メールのアカウントでログイン", ["mail"]],
  ["video", "password", "Password", "パスワード", ["pwm"]],
  ["music", "cloudid-login", "Sign in with the cloud ID", "クラウドIDでログイン", ["cloudid"]],
  ["insure", "email-link", "Link sent by email", "メールに届くリンク", ["mail"]],
  ["power", "password", "Password", "パスワード", ["pwm"]],
  ["transit", "phone-app", "Phone app", "スマホのアプリ", ["phone"]],
  ["transit", "move-cloudid", "Move to another device with the cloud ID", "クラウドIDで別の端末に移す", ["cloudid"]],
  ["photos", "cloudid-login", "Sign in with the cloud ID", "クラウドIDでログイン", ["cloudid"]],
  ["domain", "password-authapp", "Password and authenticator app", "パスワードと認証アプリ", ["pwm", "authapp"]],
  ["domain", "reset-email-sms", "Reset with email and SMS", "メールとSMSで再設定", ["mail", "number"]],
];

// Ways that rely on these were never set up by this person.
const NOT_SET_UP = new Set(["codes", "seckey"]);

/** @type {Way[]} */
const WAYS = (() => {
  /** @type {Map<string, number>} */
  const rank = new Map();
  return RAW_WAYS.map(([of, slug, label, label_ja, needs, slow = false]) => {
    const r = rank.get(of) ?? 0;
    rank.set(of, r + 1);
    return {
      id: `${of}/${slug}`,
      of,
      label,
      label_ja,
      on: !needs.some((n) => NOT_SET_UP.has(n)),
      addable: needs.some((n) => NOT_SET_UP.has(n)),
      slow,
      rank: r,
      source: null,
      needs,
    };
  });
})();

/** @type {Persona} */
export const persona = Object.freeze({ items: ITEMS, ways: WAYS });
