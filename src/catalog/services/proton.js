// Proton Account. Official ways come only from research/proton.json (checked 2026-11-20).
// Signing in with two-factor off is not described on the pages researched, so it is an assumption (typical).
// The recovery phrase, recovery email, recovery phone and emergency contact are for a forgotten password,
// so they are not ways; see lastResort.

const AUTHAPP = "https://proton.me/support/2fa-authenticator-app";
const KEY = "https://proton.me/support/2fa-security-key";
const LOST = "https://proton.me/support/two-factor-authentication-2fa#lost-device";
const RECOVERY = "https://proton.me/support/set-account-recovery-methods";

/** @type {import('../index.js').Service} */
export default {
  id: "proton",
  name: "Proton Account",
  name_ja: "Protonアカウント",
  checked: "2026-11-20",
  items: [
    { id: "proton.password", kind: "secret", name: "Proton Account password (you know it)", name_ja: "Protonアカウントのパスワード(覚えている)", have: true },
    { id: "proton.codes", kind: "object", name: "Proton 2FA recovery codes", name_ja: "Protonの2要素認証のリカバリーコードの控え", have: false },
  ],
  ways: [
    {
      id: "proton/on-phone", of: "proton", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "proton/on-computer", of: "proton", needs: ["computer"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your computer", label_ja: "パソコンでログイン済み",
    },
    {
      id: "proton/password", of: "proton", needs: ["proton.password"], on: true, slow: false, basis: "typical", addable: false,
      label: "Password only, two-factor off (assumed)", label_ja: "パスワードだけ、2要素認証なし(仮定)",
    },
    {
      id: "proton/password-authapp", of: "proton", needs: ["proton.password", "authapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + authenticator app code (2FA on)", label_ja: "パスワードと認証アプリのコード(2要素認証あり)",
      source: AUTHAPP, source_heading: "How it works",
      evidence: "With authenticator app 2FA on, signing in needs your username and password and then a six-digit code from the authenticator app.",
      claims: ["proton#0"],
    },
    {
      id: "proton/password-seckey", of: "proton", needs: ["proton.password", "seckey"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + security key (2FA on)", label_ja: "パスワードとセキュリティキー(2要素認証あり)",
      source: KEY, source_heading: "How it works",
      evidence: "With security key 2FA on, signing in needs your username and password and then the security key.",
      claims: ["proton#1"],
    },
    {
      id: "proton/password-codes", of: "proton", needs: ["proton.password", "proton.codes"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + 2FA recovery code", label_ja: "パスワードと2要素認証のリカバリーコード",
      source: LOST, source_heading: "Use a 2FA recovery code",
      evidence: "If you lose your 2FA device, you can sign in with one of the one-time recovery codes given when 2FA was set up.",
      claims: ["proton#7", "proton#10"],
    },
    {
      id: "inbox/proton", of: "inbox", needs: ["proton"], on: false, slow: false, basis: "typical", addable: false,
      label: "Proton Mail is your main email (assumed)", label_ja: "ふだんのメールがProton Mail(仮定)",
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "proton.step", default: "no",
      text: "Is two-factor authentication on for Proton?",
      text_ja: "Protonの2要素認証はオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["proton/password"],
          if: "Proton's two-factor authentication is off", if_ja: "Protonの2要素認証がオフ",
        },
        {
          id: "app", label: "Yes, an authenticator app", label_ja: "はい、認証アプリ", on: ["proton/password-authapp"],
          if: "Proton's two-factor authentication uses an authenticator app", if_ja: "Protonの2要素認証が認証アプリ",
        },
        {
          id: "key", label: "Yes, a security key", label_ja: "はい、セキュリティキー", on: ["proton/password-seckey"], have: ["seckey"],
          if: "Proton's two-factor authentication uses a security key", if_ja: "Protonの2要素認証がセキュリティキー",
        },
      ],
    },
  ],
  lastResort: {
    text: "Proton says it cannot reset a lost password for you; resetting needs a recovery email, recovery phone, recovery phrase or emergency contact set up in advance, and without one you risk permanently losing access. The pages do not say whether support can restore a locked account.",
    text_ja: "Protonは、なくしたパスワードを代わりに再設定できないと書いている。再設定には、前もって設定した復旧用のメール・電話番号・復旧フレーズ・緊急連絡先のどれかが要り、どれもなければ二度と入れなくなるおそれがある。サポートが戻してくれるかは書かれていない。",
    wait: null,
    source: RECOVERY,
    heading: "How it works",
  },
};
