// Slack. Official ways come only from research/slack.json (checked 2026-11-20).

const SIGNIN = "https://slack.com/intl/en-gb/help/articles/212681477-Sign-in-to-Slack";
const TWOFA = "https://slack.com/intl/en-gb/help/articles/204509068-Set-up-two-factor-authentication";

const TWOFA_EVIDENCE =
  "With 2FA on you enter your password and a verification code from an authentication app or a text message each time you sign in.";

/** @type {import('../index.js').Service} */
export default {
  id: "slack",
  name: "Slack",
  name_ja: "Slack",
  checked: "2026-11-20",
  items: [
    { id: "slack.codes", kind: "object", name: "Slack backup codes", name_ja: "Slackのバックアップコードの控え" , have: false },
    { id: "slack.admin", kind: "person", name: "Slack workspace owner or admin", name_ja: "Slackのワークスペースのオーナーか管理者" , have: false },
  ],
  ways: [
    {
      id: "slack/on-phone", of: "slack", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "slack/on-computer", of: "slack", needs: ["computer"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your computer", label_ja: "パソコンでログイン済み",
    },
    {
      id: "slack/email-code", of: "slack", needs: ["inbox"], on: true, slow: false, basis: "official", addable: false,
      label: "Code sent to your email (2FA off)", label_ja: "メールに届くコード(2要素認証なし)",
      source: SIGNIN, source_heading: "Sign in with email",
      evidence: "You can sign in by entering your email address and then a confirmation code that Slack sends to your email.",
      claims: ["slack#1", "slack#20"],
    },
    {
      id: "slack/google", of: "slack", needs: ["google"], on: false, slow: false, basis: "official", addable: false,
      label: "Continue with Google", label_ja: "Googleでサインイン",
      source: SIGNIN, source_heading: "Sign in with Apple or Google",
      evidence: "You can sign in with your Apple or Google account via Continue with Apple / Continue with Google.",
      claims: ["slack#2"],
    },
    {
      id: "slack/apple", of: "slack", needs: ["apple"], on: false, slow: false, basis: "official", addable: false,
      label: "Continue with Apple", label_ja: "Appleでサインイン",
      source: SIGNIN, source_heading: "Sign in with Apple or Google",
      evidence: "You can sign in with your Apple or Google account via Continue with Apple / Continue with Google.",
      claims: ["slack#2"],
    },
    {
      id: "slack/password-authapp", of: "slack", needs: ["passwords", "authapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + authenticator app code (2FA on)", label_ja: "パスワードと認証アプリのコード(2要素認証あり)",
      source: TWOFA, source_heading: "How 2FA works:", evidence: TWOFA_EVIDENCE,
      claims: ["slack#6", "slack#7"],
    },
    {
      id: "slack/password-sms", of: "slack", needs: ["passwords", "number"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + code by text (2FA on)", label_ja: "パスワードとSMSのコード(2要素認証あり)",
      source: TWOFA, source_heading: "How 2FA works:", evidence: TWOFA_EVIDENCE,
      claims: ["slack#6", "slack#7"],
    },
    {
      id: "slack/password-codes", of: "slack", needs: ["passwords", "slack.codes"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + backup code (2FA on)", label_ja: "パスワードとバックアップコード(2要素認証あり)",
      source: TWOFA, source_heading: "Backup codes",
      evidence: "If you lose your phone or delete your authentication app, you can sign in with one of your backup codes; each works once.",
      claims: ["slack#13"],
    },
    {
      id: "slack/admin", of: "slack", needs: ["slack.admin", "passwords"], on: false, slow: true, basis: "official", addable: false,
      label: "Owner or admin turns off your 2FA, then password", label_ja: "オーナーか管理者に2要素認証を切ってもらい、パスワードで入る",
      source: "https://slack.com/intl/en-gb/help/articles/212221668-Mandatory-workspace-two-factor-authentication",
      source_heading: "Restore access for people who are locked out",
      evidence: "Owners and admins can temporarily turn off 2FA for a locked-out person; the person then signs in the usual way and sets up 2FA again at that sign-in.",
      claims: ["slack#15", "slack#16"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "slack.step", default: "email",
      text: "How do you sign in to Slack?",
      text_ja: "Slackにはどうやってログインしますか?",
      options: [
        {
          id: "email", label: "A code by email", label_ja: "メールのコード", on: ["slack/email-code"],
          if: "you sign in to Slack with a code by email", if_ja: "Slackにメールのコードでログインしている",
        },
        {
          id: "google", label: "With Google", label_ja: "Googleでログイン", on: ["slack/google"],
          if: "you sign in to Slack with Google", if_ja: "SlackにGoogleでログインしている",
        },
        {
          id: "apple", label: "With Apple", label_ja: "Appleでログイン", on: ["slack/apple"],
          if: "you sign in to Slack with Apple", if_ja: "SlackにAppleでログインしている",
        },
        {
          id: "app", label: "Password, then an authenticator app", label_ja: "パスワードと認証アプリ", on: ["slack/password-authapp"],
          if: "you sign in to Slack with a password, then an authenticator app", if_ja: "Slackにパスワードと認証アプリでログインしている",
        },
        {
          id: "sms", label: "Password, then a code by text", label_ja: "パスワードとSMSのコード", on: ["slack/password-sms"],
          if: "you sign in to Slack with a password, then a code by text", if_ja: "SlackにパスワードとSMSのコードでログインしている",
        },
      ],
    },
  ],
  lastResort: null,
};
