// LINE. Official ways come only from research/line.json (checked 2026-11-20).
// LINE for PC is opt-in, so it is off by default. The passkey ways are slow: a replacement phone of the
// same OS has to be obtained first. Password reset by email and "continue with Apple/Google" are not ways:
// the official wording is "may be able to", or the pages disagree on the conditions; see lastResort.

const NUMBER = "https://help.line.me/line/smartphone/sp?contentId=20011522&lang=en";
const PASSKEY = "https://help.line.me/line/smartphone/sp?contentId=200002270&lang=en";
const FINISH = "https://help.line.me/line/smartphone/sp?contentId=50000952&lang=en";

// "The previous device is not needed" is stated on the transfer overview page (line#3); the same-OS and
// same-account condition is on the passkey page (line#4).
const PASSKEY_HEADING = "Transferring your LINE account with a passkey";
const PASSKEY_EVIDENCE =
  "With a passkey registered in advance the previous device is not needed; a new device with the same OS must be signed in with the same Apple ID or Google account as the previous one.";

/** @type {import('../index.js').Service} */
export default {
  id: "line",
  name: "LINE",
  name_ja: "LINE",
  checked: "2026-11-20",
  items: [],
  ways: [
    {
      id: "line/on-phone", of: "line", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "line/on-computer", of: "line", needs: ["computer"], on: false, slow: false, basis: "session", addable: true,
      label: "LINE for PC is signed in on your computer", label_ja: "パソコン版のLINEにログイン済み",
    },
    {
      id: "line/number-password", of: "line", needs: ["number", "passwords"], on: true, slow: false, basis: "official", addable: false,
      label: "Same phone number (SMS code) + LINE password, on a new phone (Japan, Korea, Taiwan, Thailand, Hong Kong)",
      label_ja: "新しいスマホで、同じ電話番号へのSMSのコードとLINEのパスワード(日本・韓国・台湾・タイ・香港)",
      source: NUMBER, source_heading: "Transferring your LINE account with a phone number",
      evidence: "In Hong Kong, Japan, Korea, Taiwan and Thailand you can move the account to a new phone with the same phone number by entering an SMS verification code and then your LINE password.",
      claims: ["line#5"],
    },
    {
      id: "line/passkey-apple", of: "line", needs: ["apple"], on: false, slow: true, basis: "official", addable: true,
      label: "Passkey, on a new iPhone signed in to the same Apple Account",
      label_ja: "同じAppleアカウントでサインインした新しいiPhoneでパスキーを使う",
      source: PASSKEY, source_heading: PASSKEY_HEADING, evidence: PASSKEY_EVIDENCE,
      claims: ["line#3", "line#4"],
    },
    {
      id: "line/passkey-google", of: "line", needs: ["google"], on: false, slow: true, basis: "official", addable: true,
      label: "Passkey, on a new Android phone signed in to the same Google Account",
      label_ja: "同じGoogleアカウントでログインした新しいAndroidスマホでパスキーを使う",
      source: PASSKEY, source_heading: PASSKEY_HEADING, evidence: PASSKEY_EVIDENCE,
      claims: ["line#3", "line#4"],
    },
  ],
  lastResort: {
    text: "Without the old phone and without LINE for PC or tablet: if an email address you can still receive mail at, an Apple ID or a Google account is registered, you may be able to reset the password or transfer by contacting LINE through the Inquiry Form (replies can be delayed). If none is registered, LINE says there is no way to transfer the account.",
    text_ja: "前のスマホもパソコン版・タブレット版のLINEもない場合、受信できるメールアドレス・Apple ID・Googleアカウントのどれかを登録してあれば、パスワードの再設定や、問い合わせフォームからの引き継ぎができることがある(返事が遅れることがある)。どれも登録していなければ引き継ぐ方法はない、とLINEは書いている。",
    wait: null,
    source: FINISH,
    heading: "If you can't use LINE on (or don't have) your old main device",
  },
};
