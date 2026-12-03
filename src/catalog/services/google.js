// Google Account. Official ways come only from research/google.json
// and google-authenticator.json (checked 2026-11-20).

const HELP_2SV = "https://support.google.com/accounts/answer/185839?hl=en";
const HELP_LOST = "https://support.google.com/accounts/answer/185834?hl=en";
const HELP_CODES = "https://support.google.com/accounts/answer/1187538?hl=en";
const HELP_AUTH = "https://support.google.com/accounts/answer/1066447?hl=en";

/** @type {import('../index.js').Service} */
export default {
  id: "google",
  name: "Google Account",
  name_ja: "Googleアカウント",
  checked: "2026-11-20",
  items: [
    { id: "google.password", kind: "secret", name: "Google password (you know it)", name_ja: "Googleのパスワード(覚えている)" , have: true },
    { id: "google.codes", kind: "object", name: "Google backup codes (kept off your phone)", name_ja: "Googleのバックアップコードの控え" , have: false },
  ],
  ways: [
    {
      id: "google/on-phone", of: "google", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "google/on-computer", of: "google", needs: ["computer"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your computer", label_ja: "パソコンでログイン済み",
    },
    {
      id: "google/password-sms", of: "google", needs: ["google.password", "number"], on: true, slow: false, basis: "official", addable: true,
      label: "Password + code by text or call", label_ja: "パスワードとSMSか電話のコード",
      source: HELP_2SV, source_heading: "Use other verification methods",
      evidence: "After 2-Step Verification is set up you sign in with your password plus a second step, such as a 6-digit code sent by text or voice call.",
      claims: ["google#0", "google#8", "google#15"],
    },
    {
      id: "google/password-authapp", of: "google", needs: ["google.password", "authapp"], on: false, slow: false, basis: "official", addable: true,
      label: "Password + authenticator app code", label_ja: "パスワードと認証アプリのコード",
      source: HELP_2SV, source_heading: "Use other verification methods",
      evidence: "After 2-Step Verification is set up you sign in with your password plus a second step, such as a code from an authenticator app.",
      claims: ["google#0", "google#7"],
    },
    {
      id: "google/password-seckey", of: "google", needs: ["google.password", "seckey"], on: false, slow: false, basis: "official", addable: true,
      label: "Password + security key", label_ja: "パスワードとセキュリティキー",
      source: HELP_LOST, source_heading: "My phone was lost or stolen",
      evidence: "If your phone is lost you can verify the second step with a hardware security key.",
      claims: ["google#0", "google#6", "google#15"],
    },
    {
      id: "google/password-codes", of: "google", needs: ["google.password", "google.codes"], on: false, slow: false, basis: "official", addable: true,
      label: "Password + backup code", label_ja: "パスワードとバックアップコード",
      source: HELP_CODES, source_heading: "Sign in with backup codes",
      evidence: "Saved 8-digit backup codes can be used for the second step if you lose your phone; each works once.",
      claims: ["google#0", "google#10", "google#15"],
    },
    {
      id: "inbox/gmail", of: "inbox", needs: ["google"], on: false, slow: false, basis: "typical", addable: false,
      label: "Gmail is your main email (assumed)", label_ja: "ふだんのメールがGmail(仮定)",
    },
    {
      id: "passwords/in-google", of: "passwords", needs: ["google"], on: false, slow: false, basis: "typical", addable: false,
      label: "Saved in Google Password Manager (assumed)", label_ja: "Googleパスワードマネージャーに保存(仮定)",
    },
    {
      id: "authapp/google-sync", of: "authapp", needs: ["google"], on: false, slow: true, basis: "official", addable: true,
      label: "Google Authenticator synced to your Google Account (on a new phone)",
      label_ja: "Google認証システムをGoogleアカウントで同期(新しいスマホで)",
      source: HELP_AUTH, source_heading: "Transfer your Google Authenticator codes",
      evidence: "When you sign in to your Google Account in Authenticator on a new device, synced codes appear on it automatically.",
      claims: ["google-authenticator#1", "google-authenticator#3"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "google.step", default: "sms",
      text: "After your password, what does Google ask for?",
      text_ja: "パスワードのあと、Googleは何を求めますか?",
      options: [
        {
          id: "sms", label: "A code by text", label_ja: "SMSのコード", on: ["google/password-sms"],
          if: "Google checks you with a code by text", if_ja: "Googleの確認がSMSのコード",
        },
        {
          id: "app", label: "A code from an authenticator app", label_ja: "認証アプリのコード", on: ["google/password-authapp"],
          if: "Google checks you with a code from an authenticator app", if_ja: "Googleの確認が認証アプリのコード",
        },
        {
          id: "key", label: "A security key", label_ja: "セキュリティキー", on: ["google/password-seckey"], have: ["seckey"],
          if: "Google checks you with a security key", if_ja: "Googleの確認がセキュリティキー",
        },
      ],
    },
    {
      id: "google.sync", default: "no",
      text: "Do your authenticator codes sync to your Google Account?",
      text_ja: "認証アプリのコードをGoogleアカウントに同期していますか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: [],
          if: "your authenticator codes do not sync to your Google Account", if_ja: "認証アプリのコードを同期していない",
        },
        {
          id: "yes", label: "Yes", label_ja: "はい", on: ["authapp/google-sync"],
          if: "your authenticator codes sync to your Google Account", if_ja: "認証アプリのコードをGoogleアカウントに同期している",
        },
      ],
    },
  ],
  lastResort: {
    text: "Account recovery page: answer questions about the account; Google says confirming it is you can take 3-5 business days, and it may not succeed.",
    text_ja: "アカウント復元のページで質問に答える。確認に3〜5営業日かかることがあり、通るとは限らない。",
    wait: "3 to 5 business days",
    wait_ja: "3〜5営業日後",
    source: HELP_LOST,
    heading: "If you don't have another second step or forgot your password",
  },
};
