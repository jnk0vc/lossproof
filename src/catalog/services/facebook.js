// Facebook. Official ways come only from research/facebook.json (checked 2026-11-20).
// What a person with two-factor off needs on a new device is not described on the pages read, so it is an
// assumption (typical). Passkeys are only said to be saved on the device, so they are not modelled. Resetting
// the password by phone number is left out: it does not work with the number used for two-factor (facebook#22).

const TWOFA = "https://www.facebook.com/help/148233965247823?locale=en_US";
const TROUBLE = "https://www.facebook.com/help/147926301947841?locale=en_US";
const RESET = "https://www.facebook.com/help/213395615347144?locale=en_US";

const TWOFA_HEADING = "Turn on or manage two-factor authentication";
const TWOFA_EVIDENCE =
  "With two-factor authentication on, a login from a browser or device Facebook does not recognize asks for a login code; the methods are a security key, an authentication app or text message codes.";
const TROUBLE_HEADING = "Troubleshoot login with two-factor authentication on Facebook";

/** @type {import('../index.js').Service} */
export default {
  id: "facebook",
  name: "Facebook",
  name_ja: "Facebook",
  checked: "2026-11-20",
  items: [
    { id: "facebook.codes", kind: "object", name: "Facebook recovery codes (kept off your phone)", name_ja: "Facebookのリカバリーコードの控え", have: false },
  ],
  ways: [
    {
      id: "facebook/on-phone", of: "facebook", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "facebook/on-computer", of: "facebook", needs: ["computer"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your computer", label_ja: "パソコンでログイン済み",
    },
    {
      id: "facebook/password", of: "facebook", needs: ["passwords"], on: true, slow: false, basis: "typical", addable: false,
      label: "Password only, two-factor off (assumed)", label_ja: "パスワードだけ、2要素認証なし(仮定)",
    },
    {
      id: "facebook/reset-email", of: "facebook", needs: ["inbox"], on: true, slow: false, basis: "official", addable: false,
      label: "Password reset through your email (two-factor off)", label_ja: "メールでパスワードを再設定(2要素認証なし)",
      source: RESET, source_heading: "Reset a forgotten Facebook password",
      evidence: "Forgot password? lets you find your account by email or mobile number and reset the password by following the instructions sent there.",
      claims: ["facebook#21", "facebook#24"],
    },
    {
      id: "facebook/password-authapp", of: "facebook", needs: ["passwords", "authapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + authentication app code (two-factor on)", label_ja: "パスワードと認証アプリのコード(2要素認証あり)",
      source: TWOFA, source_heading: TWOFA_HEADING, evidence: TWOFA_EVIDENCE,
      claims: ["facebook#0", "facebook#2"],
    },
    {
      id: "facebook/password-sms", of: "facebook", needs: ["passwords", "number"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + code by text (two-factor on)", label_ja: "パスワードとSMSのコード(2要素認証あり)",
      source: TWOFA, source_heading: TWOFA_HEADING, evidence: TWOFA_EVIDENCE,
      claims: ["facebook#0", "facebook#2"],
    },
    {
      id: "facebook/password-seckey", of: "facebook", needs: ["passwords", "seckey"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + security key (two-factor on)", label_ja: "パスワードとセキュリティキー(2要素認証あり)",
      source: TWOFA, source_heading: TWOFA_HEADING, evidence: TWOFA_EVIDENCE,
      claims: ["facebook#0", "facebook#2"],
    },
    {
      id: "facebook/password-codes", of: "facebook", needs: ["passwords", "facebook.codes"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + recovery code (two-factor on)", label_ja: "パスワードとリカバリーコード(2要素認証あり)",
      source: TROUBLE, source_heading: TROUBLE_HEADING,
      evidence: "A saved recovery code can be entered in place of the two-factor authentication code; you get 10 codes after turning two-factor authentication on.",
      claims: ["facebook#8", "facebook#4"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "facebook.step", default: "no",
      text: "Is two-factor authentication on for Facebook?",
      text_ja: "Facebookの2要素認証はオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["facebook/password", "facebook/reset-email"],
          if: "Facebook's two-factor authentication is off", if_ja: "Facebookの2要素認証がオフ",
        },
        {
          id: "app", label: "Yes, an authentication app", label_ja: "はい、認証アプリ", on: ["facebook/password-authapp"],
          if: "Facebook's two-factor authentication uses an authentication app", if_ja: "Facebookの2要素認証が認証アプリ",
        },
        {
          id: "sms", label: "Yes, a code by text", label_ja: "はい、SMSのコード", on: ["facebook/password-sms"],
          if: "Facebook's two-factor authentication uses a code by text", if_ja: "Facebookの2要素認証がSMSのコード",
        },
        {
          id: "key", label: "Yes, a security key", label_ja: "はい、セキュリティキー", on: ["facebook/password-seckey"], have: ["seckey"],
          if: "Facebook's two-factor authentication uses a security key", if_ja: "Facebookの2要素認証がセキュリティキー",
        },
      ],
    },
  ],
  lastResort: {
    text: "If the other options fail, you can ask Facebook to confirm your identity (a photo of a government ID, questions about the account or trusted contacts); instructions typically arrive within 1-2 business days. Without the account's email or phone you may be asked for new contact information on a device you have used before, and after a security check you wait 24 hours.",
    text_ja: "ほかの方法が使えなければ、Facebookに本人確認を頼める(身分証の写真、アカウントについての質問、信頼できる連絡先)。案内はふつう1〜2営業日で届く。アカウントのメールにも電話番号にも入れない場合は、前に使った端末で新しい連絡先を出すよう求められることがあり、セキュリティチェックのあとは24時間待つ。",
    wait: "1 to 2 business days",
    wait_ja: "1〜2営業日後",
    source: TROUBLE,
    heading: TROUBLE_HEADING,
  },
};
