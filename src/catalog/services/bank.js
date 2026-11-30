// A typical bank. Not based on any real bank's pages: every way is an assumption.

/** @type {import('../index.js').Service} */
export default {
  id: "bank",
  name: "Bank (typical setup)",
  name_ja: "銀行(よくある設定)",
  checked: null,
  items: [],
  ways: [
    {
      id: "bank/app", of: "bank", needs: ["phone"], on: true, slow: false, basis: "typical", addable: false,
      label: "Bank app on your phone (assumed)", label_ja: "スマホの銀行アプリ(仮定)",
    },
    {
      id: "bank/web-password-sms", of: "bank", needs: ["passwords", "number"], on: true, slow: false, basis: "typical", addable: false,
      label: "Website with password + code by text (assumed)", label_ja: "WebでパスワードとSMSのコード(仮定)",
    },
    {
      id: "bank/branch-id", of: "bank", needs: ["idcard"], on: true, slow: true, basis: "typical", addable: false,
      label: "Identity check at a branch (assumed)", label_ja: "窓口で本人確認(仮定)",
    },
  ],
  lastResort: null,
};
