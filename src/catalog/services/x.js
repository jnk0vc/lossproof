// X. Official ways come only from research/x.json (checked 2026-11-20).
// Signing in with two-factor off is not described on the pages read, so it is an assumption (typical).
// The pages do not say whether two-factor is asked after Google or Apple sign-in, so those ways are limited
// to two-factor off. Passkeys are not modelled.

const TWOFA = "https://help.x.com/en/managing-your-account/two-factor-authentication";
const ISSUES = "https://help.x.com/en/managing-your-account/issues-with-login-authentication";
const RESET = "https://help.x.com/en/managing-your-account/forgotten-or-lost-password-reset";
const SSO = "https://help.x.com/en/managing-your-account/sso";

const TWOFA_HEADING = "How to use two-factor authentication (introduction)";
const TWOFA_EVIDENCE =
  "With two-factor authentication on, logging in needs your password plus a code, a login confirmation in an app, or a security key; the methods are text message, authentication app and security key.";

/** @type {import('../index.js').Service} */
export default {
  id: "x",
  name: "X",
  name_ja: "X",
  checked: "2026-11-20",
  items: [
    { id: "x.codes", kind: "object", name: "X backup code (kept off your phone)", name_ja: "Xのバックアップコードの控え", have: false },
  ],
  ways: [
    {
      id: "x/on-phone", of: "x", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "x/on-computer", of: "x", needs: ["computer"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your computer", label_ja: "パソコンでログイン済み",
    },
    {
      id: "x/password", of: "x", needs: ["passwords"], on: true, slow: false, basis: "typical", addable: false,
      label: "Password only, two-factor off (assumed)", label_ja: "パスワードだけ、2要素認証なし(仮定)",
    },
    {
      id: "x/reset-email", of: "x", needs: ["inbox"], on: true, slow: false, basis: "official", addable: false,
      label: "Password reset code sent to your email (two-factor off)", label_ja: "メールに届くパスワード再設定のコード(2要素認証なし)",
      source: RESET, source_heading: "How to reset a lost or forgotten X password",
      evidence: "Resetting a forgotten password needs access to the email address or phone number on the account.",
      claims: ["x#21"],
    },
    {
      id: "x/password-authapp", of: "x", needs: ["passwords", "authapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + authenticator app code (two-factor on)", label_ja: "パスワードと認証アプリのコード(2要素認証あり)",
      source: TWOFA, source_heading: TWOFA_HEADING, evidence: TWOFA_EVIDENCE,
      claims: ["x#0", "x#5", "x#8"],
    },
    {
      id: "x/password-seckey", of: "x", needs: ["passwords", "seckey"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + security key (two-factor on)", label_ja: "パスワードとセキュリティキー(2要素認証あり)",
      source: TWOFA, source_heading: TWOFA_HEADING, evidence: TWOFA_EVIDENCE,
      claims: ["x#0", "x#5", "x#9"],
    },
    {
      id: "x/password-sms", of: "x", needs: ["passwords", "number"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + code by text (two-factor on, X Premium only)", label_ja: "パスワードとSMSのコード(2要素認証あり、X Premiumだけ)",
      source: TWOFA, source_heading: "How to use two-factor authentication (Note)",
      evidence: "Text message two-factor authentication is supported only for X Premium subscribers, and its availability may vary by country and carrier.",
      claims: ["x#0", "x#6"],
    },
    {
      id: "x/password-codes", of: "x", needs: ["passwords", "x.codes"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + backup code (two-factor on)", label_ja: "パスワードとバックアップコード(2要素認証あり)",
      source: ISSUES, source_heading: "I lost my phone",
      evidence: "If you lost your phone and generated a backup code, you can enter the backup code to access your account.",
      claims: ["x#14", "x#12"],
    },
    {
      id: "x/google", of: "x", needs: ["google"], on: false, slow: false, basis: "official", addable: false,
      label: "Sign in with Google (same email as your X account, two-factor off)",
      label_ja: "Googleでログイン(Xと同じメールアドレス、2要素認証なし)",
      source: SSO, source_heading: "How to start using Google SSO with an existing X account",
      evidence: "Google sign-in works with an existing X account when the Google account's email matches the X account's email.",
      claims: ["x#2"],
    },
    {
      id: "x/apple", of: "x", needs: ["apple"], on: false, slow: false, basis: "official", addable: false,
      label: "Sign in with Apple (connected to your X account, two-factor off)",
      label_ja: "Appleでログイン(Xのアカウントにつないである、2要素認証なし)",
      source: SSO, source_heading: "How to start using Apple SSO with an existing X account",
      evidence: "Apple sign-in can be connected to an existing X account with your Apple ID and password after verifying your identity with X.",
      claims: ["x#3"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "x.step", default: "no",
      text: "Is two-factor authentication on for X?",
      text_ja: "Xの2要素認証はオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["x/password", "x/reset-email"],
          if: "X's two-factor authentication is off", if_ja: "Xの2要素認証がオフ",
        },
        {
          id: "app", label: "Yes, an authenticator app", label_ja: "はい、認証アプリ", on: ["x/password-authapp"],
          if: "X's two-factor authentication uses an authenticator app", if_ja: "Xの2要素認証が認証アプリ",
        },
        {
          id: "key", label: "Yes, a security key", label_ja: "はい、セキュリティキー", on: ["x/password-seckey"], have: ["seckey"],
          if: "X's two-factor authentication uses a security key", if_ja: "Xの2要素認証がセキュリティキー",
        },
        {
          id: "sms", label: "Yes, a code by text (X Premium)", label_ja: "はい、SMSのコード(X Premium)", on: ["x/password-sms"],
          if: "X's two-factor authentication uses a code by text (X Premium)", if_ja: "Xの2要素認証がSMSのコード(X Premium)",
        },
      ],
    },
  ],
  lastResort: {
    text: "If you lost your phone, are logged out and have no backup code, X says to contact its support team; the pages do not say whether support can turn off two-factor authentication. Without the email or phone number on the account, X says recovery options are limited.",
    text_ja: "スマホをなくし、ログアウトしていて、バックアップコードもない場合は、サポートに連絡するようXは書いている。サポートが2要素認証を外せるかは書かれていない。アカウントのメールにも電話番号にも入れない場合、取り戻す手段は限られるとしている。",
    wait: null,
    source: ISSUES,
    heading: "I lost my phone",
  },
};
