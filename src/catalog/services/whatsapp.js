// WhatsApp. Official ways come only from research/whatsapp.json (checked 2026-11-20).
// Linked devices: another page says they disconnect after 30 days of inactivity (whatsapp#21); the shorter
// 14 days is used. Receiving the registration code by email is worded "may be able to", so it is not a way;
// see lastResort. Passkeys are not modelled.

const REG = "https://faq.whatsapp.com/506595211487528/";
const LOST = "https://faq.whatsapp.com/1007324800132703/?cms_platform=android&locale=en_US";
const LINK = "https://faq.whatsapp.com/1317564962315842/?cms_platform=android&locale=en_US";

const REG_HEADING = "About registration and two-step verification";

/** @type {import('../index.js').Service} */
export default {
  id: "whatsapp",
  name: "WhatsApp",
  name_ja: "WhatsApp",
  checked: "2026-11-20",
  items: [],
  ways: [
    {
      id: "whatsapp/on-phone", of: "whatsapp", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "whatsapp/on-computer", of: "whatsapp", needs: ["computer"], on: false, slow: false, basis: "official", addable: true,
      label: "WhatsApp already linked on your computer (stays connected for up to 14 days without your phone)",
      label_ja: "パソコンにリンク済みのWhatsApp(スマホがないと14日までしか続かない)",
      source: LINK, source_heading: "How to link a device",
      evidence: "You must log in to WhatsApp on your primary phone every 14 days to keep linked devices connected.",
      claims: ["whatsapp#20"],
    },
    {
      id: "whatsapp/sms", of: "whatsapp", needs: ["number"], on: true, slow: false, basis: "official", addable: false,
      label: "Register again with a code sent to your phone number (two-step verification off)",
      label_ja: "電話番号に届くコードで登録し直す(2段階認証なし)",
      source: REG, source_heading: REG_HEADING,
      evidence: "Registering again requires a 6-digit code sent by SMS or phone call to confirm that you own the phone number; WhatsApp says an account cannot be recovered without a SIM card with the same number.",
      claims: ["whatsapp#0", "whatsapp#14"],
    },
    {
      id: "whatsapp/sms-password", of: "whatsapp", needs: ["number", "passwords"], on: false, slow: false, basis: "official", addable: false,
      label: "Code sent to your phone number + two-step verification password", label_ja: "電話番号に届くコードと2段階認証のパスワード",
      source: REG, source_heading: REG_HEADING,
      evidence: "With two-step verification on, registering again asks for additional authentication, for which you can choose a password.",
      claims: ["whatsapp#6"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "whatsapp.step", default: "no",
      text: "Is two-step verification on for WhatsApp?",
      text_ja: "WhatsAppの2段階認証はオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["whatsapp/sms"],
          if: "WhatsApp's two-step verification is off", if_ja: "WhatsAppの2段階認証がオフ",
        },
        {
          id: "yes", label: "Yes", label_ja: "はい", on: ["whatsapp/sms-password"],
          if: "WhatsApp's two-step verification is on", if_ja: "WhatsAppの2段階認証がオン",
        },
      ],
    },
  ],
  lastResort: {
    text: "WhatsApp says it's not possible to recover an account without a SIM card with the same phone number. If you added and verified an email address beforehand, you may be able to receive the registration code by email instead. WhatsApp can't deactivate the account for you.",
    text_ja: "同じ電話番号のSIMカードがなければアカウントは取り戻せない、とWhatsAppは書いている。前もってメールアドレスを登録して確認してあれば、登録のコードをメールで受け取れることがある。WhatsApp側でアカウントを止めることはできない。",
    wait: null,
    source: LOST,
    heading: "How to recover a WhatsApp account from a lost or stolen device",
  },
};
