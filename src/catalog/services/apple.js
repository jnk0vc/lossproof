// Apple Account. Official ways come only from research/apple.json (checked 2026-11-20).

const HELP_2FA = "https://support.apple.com/en-us/102660";
const HELP_CODE = "https://support.apple.com/en-us/102606";
const HELP_KEYS = "https://support.apple.com/en-us/102637";
const HELP_RKEY = "https://support.apple.com/en-us/109345";
const HELP_RESET = "https://support.apple.com/en-us/102656";

/** @type {import('../index.js').Service} */
export default {
  id: "apple",
  name: "Apple Account",
  name_ja: "Appleアカウント",
  checked: "2026-11-20",
  items: [
    { id: "apple.password", kind: "secret", name: "Apple Account password (you know it)", name_ja: "Appleアカウントのパスワード(覚えている)" , have: true },
    { id: "apple.key", kind: "object", name: "Apple recovery key (written down)", name_ja: "Appleの復旧キーの控え" , have: false },
  ],
  ways: [
    {
      id: "apple/on-phone", of: "apple", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "apple/on-computer", of: "apple", needs: ["computer"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your computer", label_ja: "パソコンでログイン済み",
    },
    {
      id: "apple/password-sms", of: "apple", needs: ["apple.password", "number"], on: true, slow: false, basis: "official", addable: false,
      label: "Password + code to your trusted phone number", label_ja: "パスワードと信頼できる電話番号へのコード",
      source: HELP_CODE, source_heading: "Use the code displayed on your trusted device / Get a text or phone call",
      evidence: "Signing in on a new device needs the password plus a six-digit code, which can come by text or call to the trusted phone number.",
      claims: ["apple#0", "apple#3"],
    },
    {
      id: "apple/password-seckey", of: "apple", needs: ["apple.password", "seckey"], on: false, slow: false, basis: "official", addable: false,
      label: "Password + security key", label_ja: "パスワードとセキュリティキー",
      source: HELP_KEYS, source_heading: "Security Keys for Apple Account",
      evidence: "With Security Keys enabled, signing in on a new device needs the password plus a physical FIDO security key or a nearby trusted Apple device.",
      claims: ["apple#5"],
    },
    // The Apple device part was rechecked on the same page after the research (not in apple.json).
    // An Apple device may have to be obtained, so this is slow.
    {
      id: "apple/recovery-key", of: "apple", needs: ["apple.key", "number"], on: false, slow: true, basis: "official", addable: false,
      label: "Recovery key + code to your trusted phone number, on an Apple device", label_ja: "Appleのデバイスで復旧キーと信頼できる電話番号へのコード",
      source: HELP_RKEY, source_heading: "What's a recovery key? / Use a recovery key",
      evidence: "With a recovery key set up, you regain access with the 28-character recovery key together with your trusted phone number and an Apple device.",
      claims: ["apple#14"],
    },
    {
      id: "inbox/icloud", of: "inbox", needs: ["apple"], on: false, slow: false, basis: "typical", addable: false,
      label: "iCloud Mail is your main email (assumed)", label_ja: "ふだんのメールがiCloudメール(仮定)",
    },
    {
      id: "passwords/in-apple", of: "passwords", needs: ["apple"], on: false, slow: false, basis: "typical", addable: false,
      label: "Saved in iCloud Keychain (assumed)", label_ja: "iCloudキーチェーンに保存(仮定)",
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "apple.step", default: "sms",
      text: "After your password, what does Apple ask for?",
      text_ja: "パスワードのあと、Appleは何を求めますか?",
      options: [
        {
          id: "sms", label: "A code to your phone number", label_ja: "電話番号に届くコード", on: ["apple/password-sms"],
          if: "Apple checks you with a code sent to your phone number", if_ja: "Appleの確認が電話番号に届くコード",
        },
        {
          id: "key", label: "A security key", label_ja: "セキュリティキー", on: ["apple/password-seckey"], have: ["seckey"],
          if: "Apple checks you with a security key", if_ja: "Appleの確認がセキュリティキー",
        },
      ],
    },
  ],
  lastResort: {
    text: "Account recovery from iforgot.apple.com or the Apple Support app on a borrowed device: a confirmation with the expected date arrives within 72 hours and the wait may be several days or longer. A recovery contact's code or other recovery factors may be asked for.",
    text_ja: "借りた端末のiforgot.apple.comかAppleサポートアプリでアカウントの復旧を始める。72時間以内に予定日の知らせが来て、数日以上待つことがある。復旧連絡先のコードなどを求められることがある。",
    wait: "several days or longer",
    wait_ja: "数日以上あと",
    source: "https://support.apple.com/en-us/118574",
    heading: "What to expect",
  },
};
