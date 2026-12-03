// Bitwarden. Official ways come only from research/bitwarden.json (checked 2026-11-20).
// Logging in with a passkey and "Log in with device" (approval on another device) are not modelled.

const NEWDEV = "https://bitwarden.com/help/new-device-verification/";
const SETUP = "https://bitwarden.com/help/setup-two-step-login/";
const RCODE = "https://bitwarden.com/help/two-step-recovery-code/";
const LOST = "https://bitwarden.com/help/lost-two-step-device/";

const METHODS_EVIDENCE =
  "Two-step login methods include FIDO2 WebAuthn, YubiKey, an authenticator app and email; with any of them active, the emailed new-device code is not used.";

/** @type {import('../index.js').Service} */
export default {
  id: "bitwarden",
  name: "Bitwarden",
  name_ja: "Bitwarden",
  checked: "2026-11-20",
  items: [
    { id: "bitwarden.password", kind: "secret", name: "Bitwarden master password (you know it)", name_ja: "Bitwardenのマスターパスワード(覚えている)", have: true },
    { id: "bitwarden.code", kind: "object", name: "Bitwarden two-step login recovery code (kept outside the vault)", name_ja: "Bitwardenの2段階ログインのリカバリーコードの控え", have: false },
    { id: "bitwarden.contact", kind: "person", name: "Bitwarden trusted emergency contact (takeover access)", name_ja: "Bitwardenの緊急アクセスの連絡先(引き継ぎの権限つき)", have: false },
  ],
  ways: [
    {
      id: "bitwarden/on-phone", of: "bitwarden", needs: ["phone", "bitwarden.password"], on: true, slow: false, basis: "session", addable: false,
      label: "Logged-in app on your phone + master password", label_ja: "スマホのログイン済みアプリとマスターパスワード",
    },
    {
      id: "bitwarden/on-computer", of: "bitwarden", needs: ["computer", "bitwarden.password"], on: true, slow: false, basis: "session", addable: false,
      label: "Logged-in app on your computer + master password", label_ja: "パソコンのログイン済みアプリとマスターパスワード",
    },
    {
      id: "bitwarden/password-email", of: "bitwarden", needs: ["bitwarden.password", "inbox"], on: true, slow: false, basis: "official", addable: false,
      label: "Master password + verification code sent to your email (two-step login off)",
      label_ja: "マスターパスワードとメールに届く確認コード(2段階ログインなし)",
      source: NEWDEV, source_heading: "New Device Login Protection",
      evidence: "Without two-step login, after your master password you must enter a one-time verification code sent to your account email when logging in from a device you have not used before.",
      claims: ["bitwarden#0"],
    },
    {
      id: "bitwarden/password-authapp", of: "bitwarden", needs: ["bitwarden.password", "authapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Master password + authenticator app code (two-step login on)",
      label_ja: "マスターパスワードと認証アプリのコード(2段階ログインあり)",
      source: SETUP, source_heading: "Using multiple methods", evidence: METHODS_EVIDENCE,
      claims: ["bitwarden#10", "bitwarden#2"],
    },
    {
      id: "bitwarden/password-seckey", of: "bitwarden", needs: ["bitwarden.password", "seckey"], on: false, slow: false, basis: "official", addable: false,
      label: "Master password + security key (two-step login on)",
      label_ja: "マスターパスワードとセキュリティキー(2段階ログインあり)",
      source: SETUP, source_heading: "Using multiple methods", evidence: METHODS_EVIDENCE,
      claims: ["bitwarden#10", "bitwarden#2"],
    },
    {
      id: "bitwarden/recovery-code", of: "bitwarden", needs: ["bitwarden.password", "bitwarden.code"], on: false, slow: false, basis: "official", addable: false,
      label: "Master password + two-step login recovery code", label_ja: "マスターパスワードと2段階ログインのリカバリーコード",
      source: RCODE, source_heading: "Use your recovery code",
      evidence: "Entering your email, master password and recovery code logs you in and turns off all two-step login methods.",
      claims: ["bitwarden#13", "bitwarden#14"],
    },
    {
      id: "bitwarden/emergency-contact", of: "bitwarden", needs: ["bitwarden.contact"], on: false, slow: true, basis: "official", addable: true,
      label: "Trusted emergency contact takes over after the wait time (premium)",
      label_ja: "緊急アクセスの連絡先に、待ち時間のあと引き継いでもらう(プレミアム)",
      source: LOST, source_heading: "Trusted emergency contact",
      evidence: "A trusted emergency contact with takeover access can request access; after the wait time all two-step login methods are turned off and the contact can change the master password. The wait time is chosen for each contact, and the shortest is one day.",
      wait: "at least one day",
      wait_ja: "1日以上あと",
      claims: ["bitwarden#19", "bitwarden#20", "bitwarden#21"],
    },
    {
      id: "passwords/in-bitwarden", of: "passwords", needs: ["bitwarden"], on: false, slow: false, basis: "typical", addable: false,
      label: "Saved in Bitwarden (assumed)", label_ja: "Bitwardenに保存(仮定)",
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "bitwarden.step", default: "no",
      text: "Is two-step login on for Bitwarden?",
      text_ja: "Bitwardenの2段階ログインはオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["bitwarden/password-email"],
          if: "Bitwarden's two-step login is off", if_ja: "Bitwardenの2段階ログインがオフ",
        },
        {
          id: "app", label: "Yes, an authenticator app", label_ja: "はい、認証アプリ", on: ["bitwarden/password-authapp"],
          if: "Bitwarden's two-step login uses an authenticator app", if_ja: "Bitwardenの2段階ログインが認証アプリ",
        },
        {
          id: "key", label: "Yes, a security key", label_ja: "はい、セキュリティキー", on: ["bitwarden/password-seckey"], have: ["seckey"],
          if: "Bitwarden's two-step login uses a security key", if_ja: "Bitwardenの2段階ログインがセキュリティキー",
        },
      ],
    },
  ],
  lastResort: {
    text: "If none of the recovery options work, Bitwarden says it has no way to recover the account or its data: you delete the account and create a new one.",
    text_ja: "どの方法も使えなければ、Bitwardenにはアカウントもデータも戻す手段がなく、アカウントを消して作り直すことになる、と書かれている。",
    wait: null,
    source: LOST,
    heading: "When recovery methods don’t work",
  },
};
