// GitHub. Official ways come only from research/github.json (checked 2026-11-20).

const DOCS = "https://docs.github.com/en/authentication";
const SIGNIN = `${DOCS}/securing-your-account-with-two-factor-authentication-2fa/accessing-github-using-two-factor-authentication`;
const LOST = `${DOCS}/securing-your-account-with-two-factor-authentication-2fa/recovering-your-account-if-you-lose-your-2fa-credentials`;
const RESET = `${DOCS}/keeping-your-account-and-data-secure/updating-your-github-access-credentials`;

const RESET_EVIDENCE =
  "A forgotten password is reset through an emailed link, and with 2FA on you must also use a security key, GitHub Mobile, a TOTP or SMS code, or a recovery code.";

/** @type {import('../index.js').Service} */
export default {
  id: "github",
  name: "GitHub",
  name_ja: "GitHub",
  checked: "2026-11-20",
  items: [
    { id: "github.codes", kind: "object", name: "GitHub recovery codes (kept off your phone)", name_ja: "GitHubのリカバリーコードの控え" , have: false },
  ],
  ways: [
    {
      id: "github/on-phone", of: "github", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "github/on-computer", of: "github", needs: ["computer"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your computer", label_ja: "パソコンでログイン済み",
    },
    {
      id: "github/password-authapp", of: "github", needs: ["passwords", "authapp"], on: true, slow: false, basis: "official", addable: false,
      label: "Password + authenticator app code", label_ja: "パスワードと認証アプリのコード",
      source: SIGNIN, source_heading: "Performing 2FA when signing in to the website",
      evidence: "With 2FA enabled, after your password you complete sign-in with an authentication code, a GitHub Mobile notification, or a security key.",
      claims: ["github#0", "github#5"],
    },
    {
      id: "github/password-sms", of: "github", needs: ["passwords", "number"], on: false, slow: false, basis: "official", addable: true,
      label: "Password + code by text", label_ja: "パスワードとSMSのコード",
      source: LOST, source_heading: "Authenticating with a fallback number",
      evidence: "2FA can be set up with SMS, and a code sent to your fallback number can be used to regain access.",
      claims: ["github#0", "github#5", "github#13"],
    },
    {
      id: "github/password-seckey", of: "github", needs: ["passwords", "seckey"], on: false, slow: false, basis: "official", addable: true,
      label: "Password + security key", label_ja: "パスワードとセキュリティキー",
      source: LOST, source_heading: "Authenticating with a security key",
      evidence: "A security key configured for 2FA can be used to regain access.",
      claims: ["github#0", "github#12"],
    },
    {
      id: "github/password-codes", of: "github", needs: ["passwords", "github.codes"], on: false, slow: false, basis: "official", addable: true,
      label: "Password + recovery code", label_ja: "パスワードとリカバリーコード",
      source: LOST, source_heading: "Using a two-factor authentication recovery code",
      evidence: "If you lose access to your phone, you can authenticate with one of your 2FA recovery codes after entering your username and password.",
      claims: ["github#10"],
    },
    {
      id: "github/reset-authapp", of: "github", needs: ["inbox", "authapp"], on: true, slow: false, basis: "official", addable: false,
      label: "Password reset email + authenticator app code", label_ja: "パスワード再設定のメールと認証アプリのコード",
      source: RESET, source_heading: "Requesting a new password", evidence: RESET_EVIDENCE,
      claims: ["github#20"],
    },
    {
      id: "github/reset-sms", of: "github", needs: ["inbox", "number"], on: false, slow: false, basis: "official", addable: true,
      label: "Password reset email + code by text", label_ja: "パスワード再設定のメールとSMSのコード",
      source: RESET, source_heading: "Requesting a new password", evidence: RESET_EVIDENCE,
      claims: ["github#20"],
    },
    {
      id: "github/reset-seckey", of: "github", needs: ["inbox", "seckey"], on: false, slow: false, basis: "official", addable: true,
      label: "Password reset email + security key", label_ja: "パスワード再設定のメールとセキュリティキー",
      source: RESET, source_heading: "Requesting a new password", evidence: RESET_EVIDENCE,
      claims: ["github#20"],
    },
    {
      id: "github/reset-codes", of: "github", needs: ["inbox", "github.codes"], on: false, slow: false, basis: "official", addable: true,
      label: "Password reset email + recovery code", label_ja: "パスワード再設定のメールとリカバリーコード",
      source: RESET, source_heading: "Requesting a new password", evidence: RESET_EVIDENCE,
      claims: ["github#20"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "github.step", default: "app",
      text: "After your password, what does GitHub ask for?",
      text_ja: "パスワードのあと、GitHubは何を求めますか?",
      options: [
        {
          id: "app", label: "A code from an authenticator app", label_ja: "認証アプリのコード", on: ["github/password-authapp", "github/reset-authapp"],
          if: "GitHub checks you with a code from an authenticator app", if_ja: "GitHubの確認が認証アプリのコード",
        },
        {
          id: "sms", label: "A code by text", label_ja: "SMSのコード", on: ["github/password-sms", "github/reset-sms"],
          if: "GitHub checks you with a code by text", if_ja: "GitHubの確認がSMSのコード",
        },
        {
          id: "key", label: "A security key", label_ja: "セキュリティキー", on: ["github/password-seckey", "github/reset-seckey"], have: ["seckey"],
          if: "GitHub checks you with a security key", if_ja: "GitHubの確認がセキュリティキー",
        },
      ],
    },
  ],
  lastResort: {
    text: "Account recovery request: verify your email, then a device you signed in with before, an SSH key or a personal access token; GitHub Support reviews it and replies by email within three business days. The page also mentions a 3-5 day waiting period for the request, during which your 2FA credentials or recovery codes still work.",
    text_ja: "アカウントの復旧を申し込む。メールを確かめたあと、前にログインした端末・SSHキー・個人用アクセストークンのどれかで確かめる。GitHubサポートが審査して3営業日以内にメールで返事をする。",
    wait: "up to three business days",
    wait_ja: "最大3営業日後",
    source: LOST,
    heading: "Authenticating with a verified device, SSH token, or personal access token",
  },
};
