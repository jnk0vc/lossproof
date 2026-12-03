// Instagram. Official ways come only from research/instagram.json (checked 2026-11-20).
// Whether a password alone works with two-factor off is not described on the pages read, so it is an
// assumption (typical). No official page on passkeys was found.

const TWOFA = "https://help.instagram.com/566810106808145?locale=en_US";
const HACKED = "https://help.instagram.com/149494825257596?locale=en_US";
const LOSTMAIL = "https://help.instagram.com/358911864194456?locale=en_US";

const TWOFA_HEADING = "Securing your Meta Account with two-factor authentication";
const LINK_HEADING = "Request a login link from Instagram";
const LINK_EVIDENCE =
  "You can ask Instagram to send a login link to the email address or phone number on the account from Forgot password? on the login screen.";
const TWOFA_EVIDENCE =
  "With two-factor authentication on, Instagram asks for a code when you log in from a device it does not recognize; the methods are an authentication app, text message codes or WhatsApp codes.";

/** @type {import('../index.js').Service} */
export default {
  id: "instagram",
  name: "Instagram",
  name_ja: "Instagram",
  checked: "2026-11-20",
  items: [
    { id: "instagram.codes", kind: "object", name: "Instagram backup codes (kept off your phone)", name_ja: "Instagramのバックアップコードの控え", have: false },
  ],
  ways: [
    {
      id: "instagram/on-phone", of: "instagram", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "instagram/on-computer", of: "instagram", needs: ["computer"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your computer", label_ja: "パソコンでログイン済み",
    },
    {
      id: "instagram/password", of: "instagram", needs: ["passwords"], on: true, slow: false, basis: "typical", addable: false,
      label: "Password only, two-factor off (assumed)", label_ja: "パスワードだけ、2要素認証なし(仮定)",
    },
    {
      id: "instagram/link-email", of: "instagram", needs: ["inbox"], on: true, slow: false, basis: "official", addable: false,
      label: "Login link sent to your email (two-factor off)", label_ja: "メールに届くログイン用のリンク(2要素認証なし)",
      source: HACKED, source_heading: LINK_HEADING, evidence: LINK_EVIDENCE,
      claims: ["instagram#1"],
    },
    {
      id: "instagram/link-sms", of: "instagram", needs: ["number"], on: false, slow: false, basis: "official", addable: false,
      label: "Login link by text to the phone number on your account (two-factor off)",
      label_ja: "アカウントの電話番号にSMSで届くログイン用のリンク(2要素認証なし)",
      source: HACKED, source_heading: LINK_HEADING, evidence: LINK_EVIDENCE,
      claims: ["instagram#1"],
    },
    {
      id: "instagram/password-authapp", of: "instagram", needs: ["passwords", "authapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + authentication app code (two-factor on)", label_ja: "パスワードと認証アプリのコード(2要素認証あり)",
      source: TWOFA, source_heading: TWOFA_HEADING, evidence: TWOFA_EVIDENCE,
      claims: ["instagram#0", "instagram#2"],
    },
    {
      id: "instagram/password-sms", of: "instagram", needs: ["passwords", "number"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + code by text (two-factor on)", label_ja: "パスワードとSMSのコード(2要素認証あり)",
      source: TWOFA, source_heading: TWOFA_HEADING, evidence: TWOFA_EVIDENCE,
      claims: ["instagram#0", "instagram#2"],
    },
    {
      id: "instagram/password-whatsapp", of: "instagram", needs: ["passwords", "whatsapp"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + code sent to WhatsApp (two-factor on, set up after text message codes)",
      label_ja: "パスワードとWhatsAppに届くコード(2要素認証あり、SMSのあとに設定)",
      source: TWOFA, source_heading: TWOFA_HEADING,
      evidence: "WhatsApp codes are one of the two-factor methods and can be turned on only after the text message method.",
      claims: ["instagram#0", "instagram#2", "instagram#3"],
    },
    {
      id: "instagram/password-codes", of: "instagram", needs: ["passwords", "instagram.codes"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + backup code (two-factor on)", label_ja: "パスワードとバックアップコード(2要素認証あり)",
      source: TWOFA, source_heading: TWOFA_HEADING,
      evidence: "If you lose access to your phone or email and cannot get login codes, you can use a backup code to log in; the codes can be viewed only while logged in.",
      claims: ["instagram#10", "instagram#7"],
    },
    {
      id: "instagram/facebook", of: "instagram", needs: ["facebook"], on: false, slow: false, basis: "official", addable: false,
      label: "Log in with Facebook (accounts linked)", label_ja: "Facebookでログイン(アカウントをつないである)",
      source: LOSTMAIL, source_heading: "Change your Instagram account email or phone number",
      evidence: "The page on changing your email or phone number speaks of accessing Instagram with your email, phone number or Facebook login, and says that without the registered email and without linked Instagram and Facebook accounts it is unable to give you access.",
      claims: ["instagram#15", "instagram#22"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "instagram.step", default: "no",
      text: "Is two-factor authentication on for Instagram?",
      text_ja: "Instagramの2要素認証はオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["instagram/password", "instagram/link-email"],
          if: "Instagram's two-factor authentication is off", if_ja: "Instagramの2要素認証がオフ",
        },
        {
          id: "app", label: "Yes, an authentication app", label_ja: "はい、認証アプリ", on: ["instagram/password-authapp"],
          if: "Instagram's two-factor authentication uses an authentication app", if_ja: "Instagramの2要素認証が認証アプリ",
        },
        {
          id: "sms", label: "Yes, a code by text", label_ja: "はい、SMSのコード", on: ["instagram/password-sms"],
          if: "Instagram's two-factor authentication uses a code by text", if_ja: "Instagramの2要素認証がSMSのコード",
        },
        {
          id: "whatsapp", label: "Yes, a code on WhatsApp", label_ja: "はい、WhatsAppのコード", on: ["instagram/password-whatsapp"],
          if: "Instagram's two-factor authentication uses a code on WhatsApp", if_ja: "Instagramの2要素認証がWhatsAppのコード",
        },
      ],
    },
  ],
  lastResort: {
    text: "If the login link does not work, you may be able to request support from Instagram on a mobile device and verify your identity with a video selfie or by answering questions about the account; no waiting time is stated. If you cannot access the registered email and did not link Facebook, Instagram says it is unable to give you access.",
    text_ja: "ログイン用のリンクで入れなければ、スマホからInstagramにサポートを頼み、動画のセルフィーやアカウントについての質問で本人確認ができることがある。待ち時間は書かれていない。登録したメールに入れず、Facebookともつないでいなければ、アクセスを戻せないとInstagramは書いている。",
    wait: null,
    source: HACKED,
    heading: "Request a security code or support from Instagram",
  },
};
