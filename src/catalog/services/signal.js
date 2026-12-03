// Signal. Official ways come only from research/signal.json (checked 2026-11-20).
// Signal Desktop is opt-in, so it is off by default.

const REGISTER = "https://support.signal.org/hc/en-us/articles/360007318691-Register-a-phone-number";
const PIN = "https://support.signal.org/hc/en-us/articles/360007059792-Signal-PIN";
const LINKED = "https://support.signal.org/hc/en-us/articles/360007320551-Linked-Devices";

/** @type {import('../index.js').Service} */
export default {
  id: "signal",
  name: "Signal",
  name_ja: "Signal",
  checked: "2026-11-20",
  items: [
    { id: "signal.pin", kind: "secret", name: "Signal PIN (you know it)", name_ja: "SignalのPIN(覚えている)", have: true },
  ],
  ways: [
    {
      id: "signal/on-phone", of: "signal", needs: ["phone"], on: true, slow: false, basis: "session", addable: false,
      label: "Already signed in on your phone", label_ja: "スマホでログイン済み",
    },
    {
      id: "signal/on-computer", of: "signal", needs: ["computer"], on: false, slow: false, basis: "official", addable: true,
      label: "Signal Desktop already linked (unlinks within 30 days without your phone)",
      label_ja: "リンク済みのSignal Desktop(スマホがないと30日以内に切れる)",
      source: LINKED, source_heading: "Linked Devices (Note)",
      evidence: "After linking a device, your phone has to come online at least once every 30 days or the linked devices become unlinked, and relinking needs the registered phone.",
      claims: ["signal#19", "signal#21"],
    },
    {
      id: "signal/sms", of: "signal", needs: ["number"], on: true, slow: false, basis: "official", addable: false,
      label: "Register again with a code sent to your phone number (registration lock off)",
      label_ja: "電話番号に届くコードで登録し直す(登録ロックなし)",
      source: REGISTER, source_heading: "Requirements",
      evidence: "Registering Signal requires your phone number, which must be able to receive an SMS or a phone call with a verification code.",
      claims: ["signal#0"],
    },
    {
      id: "signal/sms-pin", of: "signal", needs: ["number", "signal.pin"], on: false, slow: false, basis: "official", addable: false,
      label: "Code sent to your phone number + Signal PIN (registration lock on)",
      label_ja: "電話番号に届くコードとSignalのPIN(登録ロックあり)",
      source: PIN, source_heading: "Signal PIN (Important)",
      evidence: "With registration lock enabled, if you forget your PIN you may be locked out of your account for up to 7 days; registering itself needs a code sent to your phone number.",
      claims: ["signal#7", "signal#0"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "signal.step", default: "no",
      text: "Is registration lock on for Signal?",
      text_ja: "Signalの登録ロックはオンですか?",
      options: [
        {
          id: "no", label: "No", label_ja: "いいえ", on: ["signal/sms"],
          if: "Signal's registration lock is off", if_ja: "Signalの登録ロックがオフ",
        },
        {
          id: "yes", label: "Yes", label_ja: "はい", on: ["signal/sms-pin"],
          if: "Signal's registration lock is on", if_ja: "Signalの登録ロックがオン",
        },
      ],
    },
  ],
  lastResort: {
    text: "Signal does not know your PIN and cannot reset it; with registration lock on and the PIN forgotten you may be locked out for up to 7 days. Signal cannot change or delete the account for you without the phone it was set up on.",
    text_ja: "SignalはPINを知らず、再設定もできない。登録ロックありでPINを忘れると最長7日入れないことがある。設定したスマホがなければ、Signal側でアカウントを変えたり消したりすることもできない、と書かれている。",
    wait: "up to 7 days",
    wait_ja: "最大7日後",
    source: PIN,
    heading: "Signal PIN (Important)",
  },
};
