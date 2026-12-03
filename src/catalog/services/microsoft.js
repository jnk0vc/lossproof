// Microsoft account. Official ways come only from research/microsoft.json (checked 2026-11-20).

const HELP_2SV = "https://support.microsoft.com/en-us/accounts-billing/security/how-to-use-two-step-verification-with-your-microsoft-account";
const HELP_PWLESS = "https://support.microsoft.com/en-us/accounts-billing/security/how-to-go-passwordless-with-your-microsoft-account";

/** @type {import('../index.js').Service} */
export default {
  id: "microsoft",
  name: "Microsoft account",
  name_ja: "Microsoftアカウント",
  checked: "2026-11-20",
  items: [
    { id: "microsoft.password", kind: "secret", name: "Microsoft password (you know it)", name_ja: "Microsoftのパスワード(覚えている)" , have: true },
  ],
  ways: [
    {
      id: "microsoft/on-phone", of: "microsoft", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "microsoft/on-computer", of: "microsoft", needs: ["computer"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your computer", label_ja: "パソコンでログイン済み",
    },
    {
      id: "microsoft/password-email", of: "microsoft", needs: ["microsoft.password", "inbox"], on: true, slow: false, basis: "official", addable: true,
      label: "Password + code by email", label_ja: "パスワードとメールのコード",
      source: HELP_2SV, source_heading: "What happens when you enable two-step verification for your Microsoft account?",
      evidence: "With two-step verification on, signing in on a device that isn't trusted needs the password plus a security code sent to email, phone or an authenticator app.",
      claims: ["microsoft#0", "microsoft#4"],
    },
    {
      id: "microsoft/password-sms", of: "microsoft", needs: ["microsoft.password", "number"], on: false, slow: false, basis: "official", addable: true,
      label: "Password + code by text (being phased out)", label_ja: "パスワードとSMSのコード(廃止に向かっている)",
      source: HELP_2SV, source_heading: "What happens when you enable two-step verification for your Microsoft account?",
      evidence: "With two-step verification on, signing in on a device that isn't trusted needs the password plus a security code sent to email, phone or an authenticator app.",
      claims: ["microsoft#0", "microsoft#4", "microsoft#5"],
    },
    {
      id: "microsoft/password-authapp", of: "microsoft", needs: ["microsoft.password", "authapp"], on: false, slow: false, basis: "official", addable: true,
      label: "Password + authenticator app code", label_ja: "パスワードと認証アプリのコード",
      source: HELP_2SV, source_heading: "What happens when you enable two-step verification for your Microsoft account?",
      evidence: "With two-step verification on, signing in on a device that isn't trusted needs the password plus a security code sent to email, phone or an authenticator app.",
      claims: ["microsoft#0", "microsoft#4"],
    },
    {
      id: "microsoft/passwordless-seckey", of: "microsoft", needs: ["seckey"], on: false, slow: false, basis: "official", addable: false,
      label: "Security key (passwordless account)", label_ja: "セキュリティキー(パスワードなしの設定)",
      source: HELP_PWLESS, source_heading: "How to remove the password from your Microsoft account",
      evidence: "A passwordless account can sign in with a physical security key, among other methods.",
      claims: ["microsoft#2"],
    },
    {
      id: "inbox/outlook", of: "inbox", needs: ["microsoft"], on: false, slow: false, basis: "typical", addable: false,
      label: "Outlook.com is your main email (assumed)", label_ja: "ふだんのメールがOutlook.com(仮定)",
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "microsoft.step", default: "email",
      text: "After your password, how does Microsoft check it's you?",
      text_ja: "パスワードのあと、Microsoftはどうやって本人か確かめますか?",
      options: [
        {
          id: "email", label: "A code by email", label_ja: "メールのコード", on: ["microsoft/password-email"],
          if: "Microsoft checks you with a code by email", if_ja: "Microsoftの確認がメールのコード",
        },
        {
          id: "sms", label: "A code by text", label_ja: "SMSのコード", on: ["microsoft/password-sms"],
          if: "Microsoft checks you with a code by text", if_ja: "Microsoftの確認がSMSのコード",
        },
        {
          id: "app", label: "An authenticator app", label_ja: "認証アプリ", on: ["microsoft/password-authapp"],
          if: "Microsoft checks you with an authenticator app", if_ja: "Microsoftの確認が認証アプリ",
        },
      ],
    },
  ],
  lastResort: {
    text: "Account recovery form: describe how you used the account; Microsoft answers by email within 24 hours and you may retry up to two times a day. With two-step verification on and no other method left, Microsoft says it cannot help.",
    text_ja: "アカウントの回復フォームに使い方の情報を書いて出す。24時間以内にメールで返事が来て、1日2回まで出し直せる。2段階認証がオンでほかの方法が何もないと、Microsoftは助けられないとしている。",
    wait: "up to 24 hours",
    wait_ja: "最大24時間後",
    source: "https://support.microsoft.com/en-us/accounts-billing/manage/help-with-the-microsoft-account-recovery-form",
    heading: "Step 4: What happens after you submit the Microsoft account recovery form",
  },
};
