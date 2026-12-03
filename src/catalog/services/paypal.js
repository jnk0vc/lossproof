// PayPal. Official ways come only from research/paypal.json (checked 2026-11-20).
// PayPal decides which security check options to offer ("may offer"). Email and phone number are used because
// PayPal says to keep both up to date (paypal#22). Card number, security questions and personal-info questions
// are not modelled. A remembered device "most times" logs in with email and password alone (paypal#17, paypal#18),
// so that way is a session, not official. Passkeys are not modelled.

const CHECK = "https://www.paypal.com/us/cshelp/article/why-do-i-have-to-complete-a-security-check-help171";
const TWOSV = "https://www.paypal.com/us/cshelp/article/what-is-2-step-verification-help167";
const RESET = "https://www.paypal.com/us/cshelp/article/i-forgot-my-password-how-do-i-reset-it-help143";

const CHECK_HEADING = "Why do I have to complete a security check?";
const CHECK_EMAIL_EVIDENCE =
  "PayPal may ask you to confirm your identity when you log in from a new device; one option it may offer is an email with a 6-digit code.";
const CHECK_PHONE_EVIDENCE =
  "PayPal may ask you to confirm your identity when you log in from a new device; the options it may offer include a text (a reply prompt or a 6-digit code) and a phone call.";
const RESET_HEADING = "I forgot my password. How do I reset it?";
const RESET_EVIDENCE =
  "To reset a forgotten password you choose how to complete the security check and then create a new password.";

/** @type {import('../index.js').Service} */
export default {
  id: "paypal",
  name: "PayPal",
  name_ja: "PayPal",
  checked: "2026-11-20",
  items: [],
  ways: [
    {
      id: "paypal/on-phone", of: "paypal", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "paypal/on-computer", of: "paypal", needs: ["computer", "passwords"], on: true, slow: false, basis: "session", addable: false,
      label: "Remembered computer + password", label_ja: "覚えさせたパソコンとパスワード",
    },
    {
      id: "paypal/password-email", of: "paypal", needs: ["passwords", "inbox"], on: true, slow: false, basis: "official", addable: false,
      label: "Password + security check code sent to your email", label_ja: "パスワードと、メールに届くセキュリティチェックのコード",
      source: CHECK, source_heading: CHECK_HEADING, evidence: CHECK_EMAIL_EVIDENCE,
      claims: ["paypal#1", "paypal#2", "paypal#4"],
    },
    {
      id: "paypal/password-sms", of: "paypal", needs: ["passwords", "number"], on: true, slow: false, basis: "official", addable: false,
      label: "Password + security check code by text or call", label_ja: "パスワードと、SMSか電話で届くセキュリティチェックのコード",
      source: CHECK, source_heading: CHECK_HEADING, evidence: CHECK_PHONE_EVIDENCE,
      claims: ["paypal#1", "paypal#2", "paypal#5"],
    },
    {
      id: "paypal/password-authapp", of: "paypal", needs: ["passwords", "authapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + authenticator app code (2-step verification on)", label_ja: "パスワードと認証アプリのコード(2段階認証あり)",
      source: TWOSV, source_heading: "What is 2-step verification?",
      evidence: "PayPal's 2-step verification can be set up with an authenticator app under Settings > Security.",
      claims: ["paypal#15"],
    },
    {
      id: "paypal/reset-email", of: "paypal", needs: ["inbox"], on: true, slow: false, basis: "official", addable: false,
      label: "Forgot password + security check code sent to your email", label_ja: "パスワードの再設定と、メールに届くセキュリティチェックのコード",
      source: RESET, source_heading: RESET_HEADING, evidence: RESET_EVIDENCE,
      claims: ["paypal#24", "paypal#4"],
    },
    {
      id: "paypal/reset-sms", of: "paypal", needs: ["number"], on: true, slow: false, basis: "official", addable: false,
      label: "Forgot password + security check code by text or call", label_ja: "パスワードの再設定と、SMSか電話で届くセキュリティチェックのコード",
      source: RESET, source_heading: RESET_HEADING, evidence: RESET_EVIDENCE,
      claims: ["paypal#24", "paypal#5"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "paypal.step", default: "no",
      text: "Is 2-step verification with an authenticator app on for PayPal?",
      text_ja: "PayPalで認証アプリを使う2段階認証はオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["paypal/password-email", "paypal/password-sms", "paypal/reset-email", "paypal/reset-sms"],
          if: "PayPal's 2-step verification with an authenticator app is off", if_ja: "PayPalで認証アプリを使う2段階認証がオフ",
        },
        {
          id: "app", label: "Yes", label_ja: "はい", on: ["paypal/password-authapp"],
          if: "PayPal's 2-step verification with an authenticator app is on", if_ja: "PayPalで認証アプリを使う2段階認証がオン",
        },
      ],
    },
  ],
  lastResort: {
    text: "If the security check fails after a number of attempts, PayPal says to wait 24 hours before trying again or to call PayPal. The pages read mention no backup codes.",
    text_ja: "セキュリティチェックに何度か失敗したら、24時間待ってやり直すか、PayPalに電話するよう書かれている。読んだページにバックアップコードの記述はなかった。",
    wait: "24 hours",
    wait_ja: "24時間後",
    source: CHECK,
    heading: CHECK_HEADING,
  },
};
