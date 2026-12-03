// Dropbox. Official ways come only from research/dropbox.json (checked 2026-11-20).
// Passkeys are not modelled yet; a backup number and a recovery email point at things this catalog cannot see.

const ISSUES = "https://help.dropbox.com/account-access/issues-2-factor-authentication";
const ENABLE = "https://help.dropbox.com/account-access/enable-2-factor-authentication";
const ONETIME = "https://help.dropbox.com/account-access/one-time-code";
const RESET = "https://help.dropbox.com/security/password-reset";

const LOST_HEADING = "What if I lost my phone or changed my phone number?";
// The sentence is from the introduction of the troubleshooting page (dropbox#0); the setup page (dropbox#8)
// names the two kinds of code.
const TWOFA_HEADING = "How to troubleshoot 2-factor authentication issues (introduction)";
const TWOFA_EVIDENCE =
  "With 2FA on, signing in needs your password plus a code sent by text message or shown in an authenticator app.";

/** @type {import('../index.js').Service} */
export default {
  id: "dropbox",
  name: "Dropbox",
  name_ja: "Dropbox",
  checked: "2026-11-20",
  items: [
    { id: "dropbox.codes", kind: "object", name: "Dropbox emergency backup codes (kept off your phone)", name_ja: "Dropboxの緊急用バックアップコードの控え", have: false },
  ],
  ways: [
    {
      id: "dropbox/on-phone", of: "dropbox", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "dropbox/on-computer", of: "dropbox", needs: ["computer"], on: true, slow: false, basis: "official", addable: false,
      label: "Dropbox desktop app on your computer", label_ja: "パソコンのDropboxデスクトップアプリ",
      source: ISSUES, source_heading: LOST_HEADING,
      evidence: "A computer with the Dropbox desktop app is a trusted device: the globe icon opens dropbox.com already logged in.",
      claims: ["dropbox#22"],
    },
    {
      id: "dropbox/password-email", of: "dropbox", needs: ["passwords", "inbox"], on: true, slow: false, basis: "official", addable: false,
      label: "Password + one-time code sent to your email (2FA off)", label_ja: "パスワードとメールに届くコード(2段階認証なし)",
      source: ONETIME, source_heading: "Why did I get an email about a one-time security code?",
      evidence: "Dropbox emails a 6-digit one-time security code when you access your account from an unrecognized device or location.",
      claims: ["dropbox#1"],
    },
    {
      id: "dropbox/reset-email", of: "dropbox", needs: ["inbox"], on: true, slow: false, basis: "official", addable: false,
      label: "Password reset link + one-time code, both sent to your email (2FA off)",
      label_ja: "メールに届くパスワード再設定のリンクとコード(2段階認証なし)",
      source: RESET, source_heading: "How to reset your Dropbox password",
      evidence: "A forgotten password is reset through a link sent to the account's email address, and a new device then gets a one-time code by email.",
      claims: ["dropbox#26", "dropbox#1"],
    },
    {
      id: "dropbox/password-sms", of: "dropbox", needs: ["passwords", "number"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + code by text (2FA on)", label_ja: "パスワードとSMSのコード(2段階認証あり)",
      source: ISSUES, source_heading: TWOFA_HEADING, evidence: TWOFA_EVIDENCE,
      claims: ["dropbox#0", "dropbox#8"],
    },
    {
      id: "dropbox/password-authapp", of: "dropbox", needs: ["passwords", "authapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + authenticator app code (2FA on)", label_ja: "パスワードと認証アプリのコード(2段階認証あり)",
      source: ISSUES, source_heading: TWOFA_HEADING, evidence: TWOFA_EVIDENCE,
      claims: ["dropbox#0", "dropbox#8"],
    },
    {
      id: "dropbox/password-seckey", of: "dropbox", needs: ["passwords", "seckey"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + security key on dropbox.com (2FA on)", label_ja: "パスワードとセキュリティキー(dropbox.com、2段階認証あり)",
      source: ENABLE, source_heading: "Where can I use my security key?",
      evidence: "A security key can be added once 2FA is set up with text messages or an authenticator app, and works for signing in on dropbox.com in Chrome or Firefox.",
      claims: ["dropbox#14", "dropbox#15"],
    },
    {
      id: "dropbox/password-codes", of: "dropbox", needs: ["passwords", "dropbox.codes"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + emergency backup code (2FA on)", label_ja: "パスワードと緊急用バックアップコード(2段階認証あり)",
      source: ISSUES, source_heading: LOST_HEADING,
      evidence: "If you lost your phone, you can enter one of the emergency backup codes you got when turning on 2FA; each works once.",
      claims: ["dropbox#11", "dropbox#18"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "dropbox.step", default: "no",
      text: "Is two-step verification on for Dropbox?",
      text_ja: "Dropboxの2段階認証はオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["dropbox/password-email", "dropbox/reset-email"],
          if: "Dropbox's two-step verification is off", if_ja: "Dropboxの2段階認証がオフ",
        },
        {
          id: "sms", label: "Yes, a code by text", label_ja: "はい、SMSのコード", on: ["dropbox/password-sms"],
          if: "Dropbox's two-step verification uses a code by text", if_ja: "Dropboxの2段階認証がSMSのコード",
        },
        {
          id: "app", label: "Yes, an authenticator app", label_ja: "はい、認証アプリ", on: ["dropbox/password-authapp"],
          if: "Dropbox's two-step verification uses an authenticator app", if_ja: "Dropboxの2段階認証が認証アプリ",
        },
      ],
    },
  ],
  lastResort: {
    text: "If none of the lost-phone methods work, Dropbox says to contact support; the pages do not say whether support can turn off 2FA. If you forgot the password and cannot get into the account email, Dropbox says you cannot log in.",
    text_ja: "スマホをなくしたときの方法がどれも使えなければ、Dropboxはサポートへの連絡を案内している。サポートが2段階認証を外せるかは書かれていない。パスワードを忘れ、アカウントのメールにも入れない場合はログインできないとしている。",
    wait: null,
    source: ISSUES,
    heading: LOST_HEADING,
  },
};
