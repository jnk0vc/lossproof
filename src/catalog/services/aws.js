// AWS (root user). Official ways come only from research/aws.json (checked 2026-11-20).
// No "already signed in" ways: console sign-ins do not last long (not from the research; left out on the safe side).
// AWS sometimes emails a verification code at sign-in (aws#2), but not every time, so it is not a need.
// Passkeys are not modelled.

const SIGNIN = "https://docs.aws.amazon.com/signin/latest/userguide/introduction-to-root-user-sign-in-tutorial.html";
const LOSTMFA = "https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_mfa_lost-or-broken.html";
const FIDO = "https://docs.aws.amazon.com/IAM/latest/UserGuide/enable-fido-mfa-for-root.html";
const TROUBLE = "https://docs.aws.amazon.com/signin/latest/userguide/troubleshooting-sign-in-issues.html";

const RESET_HEADING = "I forgot my root user password for my AWS account";
const RESET_EVIDENCE =
  "A forgotten root user password is reset through a link emailed to the account email address; MFA is still required to sign in.";

/** @type {import('../index.js').Service} */
export default {
  id: "aws",
  name: "AWS (root user)",
  name_ja: "AWS(ルートユーザー)",
  checked: "2026-11-20",
  items: [],
  ways: [
    {
      id: "aws/password-authapp", of: "aws", needs: ["passwords", "authapp"], on: true, slow: false, basis: "official", addable: false,
      label: "Root password + authenticator app code", label_ja: "ルートユーザーのパスワードと認証アプリのコード",
      source: SIGNIN, source_heading: "To sign in as the root user",
      evidence: "The root user signs in with the account email address and password and then authenticates with MFA, which is required for every root user.",
      claims: ["aws#0", "aws#1", "aws#4"],
    },
    {
      id: "aws/password-seckey", of: "aws", needs: ["passwords", "seckey"], on: false, slow: false, basis: "official", addable: true,
      label: "Root password + security key", label_ja: "ルートユーザーのパスワードとセキュリティキー",
      source: FIDO, source_heading: "Enable a passkey or security key for the root user (console)",
      evidence: "Root user MFA can be a passkey or security key; once registered, it completes sign-in after the password. Up to eight MFA devices can be registered.",
      claims: ["aws#3", "aws#4", "aws#7"],
    },
    {
      id: "aws/alt-factors", of: "aws", needs: ["passwords", "inbox", "number"], on: true, slow: false, basis: "official", addable: false,
      label: "Root password + email verification + call to your contact phone number (when MFA is unavailable)",
      label_ja: "ルートユーザーのパスワードと、メールでの確認と、連絡先の電話番号への自動音声(MFAが使えないとき)",
      source: LOSTMFA, source_heading: "To sign in using alternative factors of authentication as an AWS account root user",
      evidence: "If the root user cannot use MFA, it can sign in by verifying the account email and then the primary contact phone number through an automated call.",
      claims: ["aws#10"],
    },
    {
      id: "aws/reset-authapp", of: "aws", needs: ["inbox", "authapp"], on: true, slow: false, basis: "official", addable: false,
      label: "Password reset email + authenticator app code", label_ja: "パスワード再設定のメールと認証アプリのコード",
      source: TROUBLE, source_heading: RESET_HEADING, evidence: RESET_EVIDENCE,
      claims: ["aws#16", "aws#0"],
    },
    {
      id: "aws/reset-seckey", of: "aws", needs: ["inbox", "seckey"], on: false, slow: false, basis: "official", addable: true,
      label: "Password reset email + security key", label_ja: "パスワード再設定のメールとセキュリティキー",
      source: TROUBLE, source_heading: RESET_HEADING, evidence: RESET_EVIDENCE,
      claims: ["aws#16", "aws#3", "aws#4"],
    },
    {
      id: "aws/reset-alt-factors", of: "aws", needs: ["inbox", "number"], on: true, slow: false, basis: "official", addable: false,
      label: "Password reset email + email verification + call to your contact phone number",
      label_ja: "パスワード再設定のメールと、メールでの確認と、連絡先の電話番号への自動音声",
      source: TROUBLE, source_heading: RESET_HEADING,
      evidence: "A forgotten root user password is reset through an emailed link, and without MFA the root user can sign in by verifying the account email and the primary contact phone number.",
      claims: ["aws#16", "aws#10"],
    },
  ],
  // Questions shown instead of single ways; on = ways used with that answer (see catalog/index.js).
  questions: [
    {
      id: "aws.step", default: "app",
      text: "What is the MFA device on your AWS root user?",
      text_ja: "AWSのルートユーザーのMFAデバイスは何ですか?",
      options: [
        {
          id: "app", label: "An authenticator app", label_ja: "認証アプリ", on: ["aws/password-authapp", "aws/reset-authapp"],
          if: "the MFA device on your AWS root user is an authenticator app", if_ja: "AWSのルートユーザーのMFAが認証アプリ",
        },
        {
          id: "key", label: "A security key", label_ja: "セキュリティキー", on: ["aws/password-seckey", "aws/reset-seckey"], have: ["seckey"],
          if: "the MFA device on your AWS root user is a security key", if_ja: "AWSのルートユーザーのMFAがセキュリティキー",
        },
      ],
    },
  ],
  lastResort: {
    text: "If you cannot verify the account email and the primary contact phone number, you must contact AWS Support to deactivate the MFA device; no waiting time is stated. Support cannot change the credentials associated with an account.",
    text_ja: "アカウントのメールと連絡先の電話番号を確かめられない場合は、AWSサポートに連絡してMFAの端末を外してもらう必要がある。待ち時間は書かれていない。サポートはアカウントの認証情報を変えられない、とも書かれている。",
    wait: null,
    source: LOSTMFA,
    heading: "Recovering a root user MFA device",
  },
};
