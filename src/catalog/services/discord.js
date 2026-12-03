// Discord. Official ways come only from research/discord.json (checked 2026-11-20).
// Passkey login and QR code login (needs the logged-in phone app) are not modelled. The pages do not say
// whether an SMS code or a backup code works for a password reset, so the reset way uses the authenticator app only.

const LOGIN = "https://support.discord.com/hc/en-us/articles/360057027354-How-to-Log-In-to-your-Discord-Account";
const MFA = "https://support.discord.com/hc/en-us/articles/219576828-Setting-up-Multi-Factor-Authentication";
const LOCKED = "https://support.discord.com/hc/en-us/articles/115001221072-How-to-Recover-Your-Discord-Account-When-Locked-Out-of-Multi-Factor-Authentication-MFA";
const RESET = "https://support.discord.com/hc/en-us/articles/218410947-How-to-Reset-or-Change-Your-Forgotten-Password-on-Discord";
const KEYS = "https://support.discord.com/hc/en-us/articles/25966860846231-Security-Keys-Passkeys-and-Passwordless-Login-on-Discord";

/** @type {import('../index.js').Service} */
export default {
  id: "discord",
  name: "Discord",
  name_ja: "Discord",
  checked: "2026-11-20",
  items: [
    { id: "discord.codes", kind: "object", name: "Discord backup codes (kept off your phone)", name_ja: "Discordのバックアップコードの控え", have: false },
  ],
  ways: [
    {
      id: "discord/on-phone", of: "discord", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "discord/on-computer", of: "discord", needs: ["computer"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your computer", label_ja: "パソコンでログイン済み",
    },
    {
      id: "discord/password", of: "discord", needs: ["passwords"], on: true, slow: false, basis: "official", addable: false,
      label: "Email + password (MFA off)", label_ja: "メールアドレスとパスワード(多要素認証なし)",
      source: LOGIN, source_heading: "How To Log In To Discord On Desktop/Browser",
      evidence: "Logging in with a password uses your email address or a verified phone number plus your password.",
      claims: ["discord#0"],
    },
    {
      id: "discord/reset-email", of: "discord", needs: ["inbox"], on: true, slow: false, basis: "official", addable: false,
      label: "Password reset email (MFA off)", label_ja: "パスワード再設定のメール(多要素認証なし)",
      source: RESET, source_heading: "How To Reset Your Password",
      evidence: "A forgotten password is reset through instructions emailed to the account's email address.",
      claims: ["discord#19"],
    },
    {
      id: "discord/password-authapp", of: "discord", needs: ["passwords", "authapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + authenticator app code (MFA on)", label_ja: "パスワードと認証アプリのコード(多要素認証あり)",
      source: MFA, source_heading: "Types Of Multi-Factor Authentication",
      evidence: "Discord's MFA types are security keys, an authenticator app and SMS; SMS can be enabled only after an authenticator app is set up.",
      claims: ["discord#5", "discord#6"],
    },
    {
      id: "discord/password-sms", of: "discord", needs: ["passwords", "number"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + code by text (MFA on, set up after an authenticator app)",
      label_ja: "パスワードとSMSのコード(多要素認証あり、認証アプリのあとに設定)",
      source: LOCKED, source_heading: "How To Receive A SMS Authentication Code",
      evidence: "If SMS MFA is set up, you can choose a code sent to your phone instead of the authenticator code.",
      claims: ["discord#14", "discord#6"],
    },
    {
      id: "discord/password-seckey", of: "discord", needs: ["passwords", "seckey"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + security key (MFA on)", label_ja: "パスワードとセキュリティキー(多要素認証あり)",
      source: KEYS, source_heading: "How To Use Security Keys",
      evidence: "A security key is an extra challenge after you enter your username and password.",
      claims: ["discord#10", "discord#5"],
    },
    {
      id: "discord/password-codes", of: "discord", needs: ["passwords", "discord.codes"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + backup code (MFA on)", label_ja: "パスワードとバックアップコード(多要素認証あり)",
      source: LOCKED, source_heading: "Disabling MFA if You're not Logged Into Your Discord Account",
      evidence: "If you are locked out of MFA and not logged in anywhere, you can log in with an unused 8-digit backup code.",
      claims: ["discord#13", "discord#11"],
    },
    {
      id: "discord/reset-authapp", of: "discord", needs: ["inbox", "authapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Password reset email + authenticator app code (MFA on)", label_ja: "パスワード再設定のメールと認証アプリのコード(多要素認証あり)",
      source: RESET, source_heading: "How To Reset Your Password (Tip)",
      evidence: "With MFA enabled, you are asked for your MFA code before you can reset the password through the emailed instructions.",
      claims: ["discord#19", "discord#20"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "discord.step", default: "no",
      text: "Is multi-factor authentication on for Discord?",
      text_ja: "Discordの多要素認証はオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["discord/password", "discord/reset-email"],
          if: "Discord's multi-factor authentication is off", if_ja: "Discordの多要素認証がオフ",
        },
        {
          id: "app", label: "Yes, an authenticator app", label_ja: "はい、認証アプリ", on: ["discord/password-authapp", "discord/reset-authapp"],
          if: "Discord's multi-factor authentication uses an authenticator app", if_ja: "Discordの多要素認証が認証アプリ",
        },
        {
          id: "appsms", label: "Yes, an authenticator app and text messages", label_ja: "はい、認証アプリとSMS", on: ["discord/password-authapp", "discord/password-sms", "discord/reset-authapp"],
          if: "Discord's multi-factor authentication uses an authenticator app or SMS", if_ja: "Discordの多要素認証が認証アプリとSMS",
        },
      ],
    },
  ],
  lastResort: {
    text: "Discord Support is not able to remove MFA from an account, and without your backup codes it cannot issue new ones. Support also cannot reset your password for you.",
    text_ja: "Discordのサポートはアカウントの多要素認証を外せず、バックアップコードがなければ新しいコードも出せない、と書かれている。パスワードの再設定も代わりにはできない。",
    wait: null,
    source: MFA,
    heading: "Setting up Multi-Factor Authentication (Important note)",
  },
};
