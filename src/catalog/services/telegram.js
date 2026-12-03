// Telegram. Official ways come only from research/telegram.json (checked 2026-11-20).
// The desktop app is opt-in, so it is off by default. Passkeys and a recovery email are not modelled.

const FAQ = "https://telegram.org/faq";
const FAQ_2SV = "https://telegram.org/faq#q-how-does-2-step-verification-work";

const TWOSV_HEADING = "Q: How does 2-Step Verification work?";

/** @type {import('../index.js').Service} */
export default {
  id: "telegram",
  name: "Telegram",
  name_ja: "Telegram",
  checked: "2026-11-20",
  items: [],
  ways: [
    {
      id: "telegram/on-phone", of: "telegram", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "telegram/on-computer", of: "telegram", needs: ["computer"], on: false, slow: false, basis: "official", addable: true,
      label: "Telegram on your computer is signed in", label_ja: "パソコンのTelegramにログイン済み",
      source: FAQ, source_heading: "Q: Which devices can I use?",
      evidence: "You can be logged in on as many devices as you like at the same time, and with Telegram on another device you can still manage the account after your phone is stolen.",
      claims: ["telegram#14", "telegram#11"],
    },
    {
      id: "telegram/sms", of: "telegram", needs: ["number"], on: true, slow: false, basis: "official", addable: false,
      label: "Login code by text to your phone number (2-Step Verification off)",
      label_ja: "電話番号にSMSで届くログインコード(2段階認証なし)",
      source: FAQ_2SV, source_heading: TWOSV_HEADING,
      evidence: "Logging in uses your phone number and a login code sent by SMS; the phone number alone is enough unless 2-Step Verification is on.",
      claims: ["telegram#0", "telegram#10"],
    },
    {
      id: "telegram/sms-password", of: "telegram", needs: ["number", "passwords"], on: false, slow: false, basis: "official", addable: false,
      label: "Login code by text + 2-Step Verification password", label_ja: "SMSのログインコードと2段階認証のパスワード",
      source: FAQ_2SV, source_heading: TWOSV_HEADING,
      evidence: "With 2-Step Verification on, you need both an SMS code and your password to log in.",
      claims: ["telegram#8"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "telegram.step", default: "no",
      text: "Is Two-Step Verification on for Telegram?",
      text_ja: "Telegramの2段階認証はオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["telegram/sms"],
          if: "Telegram's Two-Step Verification is off", if_ja: "Telegramの2段階認証がオフ",
        },
        {
          id: "yes", label: "Yes", label_ja: "はい", on: ["telegram/sms-password"],
          if: "Telegram's Two-Step Verification is on", if_ja: "Telegramの2段階認証がオン",
        },
      ],
    },
  ],
  lastResort: {
    text: "Telegram says it can't help unless you have access to the phone number or to Telegram on one of your devices. The support form relies on volunteers and no response time is given.",
    text_ja: "電話番号か、ログイン済みの端末のTelegramのどちらかがなければ助けられない、とTelegramは書いている。サポートのフォームはボランティアが対応していて、返事までの時間は書かれていない。",
    wait: null,
    source: FAQ,
    heading: "Q: My phone was stolen, what do I do?",
  },
};
