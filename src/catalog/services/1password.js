// 1Password. Official ways come only from research/1password.json (checked 2026-11-20).

const FORGOT = "https://support.1password.com/forgot-account-password/";
const KIT = "https://support.1password.com/emergency-kit/";
const TWOFA = "https://support.1password.com/two-factor-authentication/";

const UNLOCK_EVIDENCE =
  "Unlocking a signed-in app with biometrics eventually expires, so you then need your account password.";
const KIT_2FA_EVIDENCE =
  "With two-factor authentication on, a new device needs a second factor (an authenticator app or a security key) besides the account password and Secret Key.";

/** @type {import('../index.js').Service} */
export default {
  id: "1password",
  name: "1Password",
  name_ja: "1Password",
  checked: "2026-11-20",
  items: [
    { id: "1password.password", kind: "secret", name: "1Password account password (you know it)", name_ja: "1Passwordのアカウントパスワード(覚えている)" , have: true },
    { id: "1password.kit", kind: "object", name: "1Password Emergency Kit (with your Secret Key)", name_ja: "1PasswordのEmergency Kit(Secret Key入り)" , have: false },
    { id: "1password.codes", kind: "object", name: "1Password recovery code", name_ja: "1Passwordのリカバリーコードの控え" , have: false },
    { id: "1password.organizer", kind: "person", name: "1Password family organizer", name_ja: "1Passwordファミリーの管理者" , have: false },
  ],
  ways: [
    {
      id: "1password/on-phone", of: "1password", needs: ["phone", "1password.password"], on: true, slow: false, basis: "official", addable: false,
      label: "Signed-in app on your phone + account password", label_ja: "スマホのログイン済みアプリとアカウントパスワード",
      source: FORGOT, source_heading: "Recover using Touch ID or Apple Watch (and the other platform sections)",
      evidence: UNLOCK_EVIDENCE, claims: ["1password#17", "1password#18"],
    },
    {
      id: "1password/on-computer", of: "1password", needs: ["computer", "1password.password"], on: true, slow: false, basis: "official", addable: false,
      label: "Signed-in app on your computer + account password", label_ja: "パソコンのログイン済みアプリとアカウントパスワード",
      source: FORGOT, source_heading: "Recover using Touch ID or Apple Watch (and the other platform sections)",
      evidence: UNLOCK_EVIDENCE, claims: ["1password#17", "1password#18"],
    },
    {
      id: "1password/kit", of: "1password", needs: ["1password.password", "1password.kit"], on: true, slow: false, basis: "official", addable: false,
      label: "Account password + Emergency Kit (two-factor off)", label_ja: "アカウントパスワードとEmergency Kit(2要素認証なし)",
      source: KIT, source_heading: "Use your Emergency Kit",
      evidence: "The Emergency Kit holds the Secret Key and sign-in details, which with the account password are everything needed to sign in.",
      claims: ["1password#0", "1password#1", "1password#10"],
    },
    {
      id: "1password/kit-authapp", of: "1password", needs: ["1password.password", "1password.kit", "authapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Account password + Emergency Kit + authenticator app code", label_ja: "アカウントパスワードとEmergency Kitと認証アプリのコード",
      source: TWOFA, source_heading: "Turn on two-factor authentication for your 1Password account (introduction)",
      evidence: KIT_2FA_EVIDENCE, claims: ["1password#3", "1password#5"],
    },
    {
      id: "1password/kit-seckey", of: "1password", needs: ["1password.password", "1password.kit", "seckey"], on: false, slow: false, basis: "official", addable: false,
      label: "Account password + Emergency Kit + security key", label_ja: "アカウントパスワードとEmergency Kitとセキュリティキー",
      source: TWOFA, source_heading: "Turn on two-factor authentication for your 1Password account (introduction)",
      evidence: KIT_2FA_EVIDENCE, claims: ["1password#3", "1password#5"],
    },
    {
      id: "1password/recovery-code", of: "1password", needs: ["1password.codes", "inbox"], on: false, slow: true, basis: "official", addable: false,
      label: "Recovery code + account email", label_ja: "リカバリーコードとアカウントのメール",
      source: "https://support.1password.com/recovery-codes/", source_heading: "Recover your account / Get help",
      evidence: "A recovery code used on 1Password.com with access to the account email lets you set a new password, but it is blocked for 24 hours after a recent sign-in.",
      wait: "up to 24 hours",
      wait_ja: "最大24時間後",
      claims: ["1password#12", "1password#13"],
    },
    {
      id: "1password/organizer", of: "1password", needs: ["1password.organizer", "inbox"], on: false, slow: true, basis: "official", addable: false,
      label: "Family organizer recovers your account", label_ja: "ファミリーの管理者に復旧してもらう",
      source: "https://support.1password.com/recovery/", source_heading: "Before you begin / Begin recovery / Complete recovery",
      evidence: "A family organizer can begin recovery; you confirm by email, set a new password, and the organizer completes it.",
      claims: ["1password#9", "1password#14"],
    },
    {
      id: "passwords/in-1password", of: "passwords", needs: ["1password"], on: false, slow: false, basis: "typical", addable: false,
      label: "Saved in 1Password (assumed)", label_ja: "1Passwordに保存(仮定)",
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "1password.step", default: "no",
      text: "Is two-factor authentication on for 1Password?",
      text_ja: "1Passwordの2要素認証はオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["1password/kit"],
          if: "1Password's two-factor authentication is off", if_ja: "1Passwordの2要素認証がオフ",
        },
        {
          id: "app", label: "Yes, an authenticator app", label_ja: "はい、認証アプリ", on: ["1password/kit-authapp"],
          if: "1Password's two-factor authentication uses an authenticator app", if_ja: "1Passwordの2要素認証が認証アプリ",
        },
        {
          id: "key", label: "Yes, a security key", label_ja: "はい、セキュリティキー", on: ["1password/kit-seckey"], have: ["seckey"],
          if: "1Password's two-factor authentication uses a security key", if_ja: "1Passwordの2要素認証がセキュリティキー",
        },
      ],
    },
  ],
  lastResort: {
    text: "If none of the steps work, 1Password says you will need to start over; contact 1Password Support.",
    text_ja: "どれもうまくいかなければ、1Passwordは最初からやり直すしかないとしている。1Passwordのサポートに連絡する。",
    wait: null,
    source: FORGOT,
    heading: "Get more help",
  },
};
