// Every sentence the page shows, in English and Japanese. Both web/model.js (in the worker) and web/main.js read it.
// A value is a string, a table of names, or a function of counts and names.

// English counts are words up to twelve, then digits.
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const word = (n) => (n < NUM.length ? NUM[n] : String(n));
const Word = (n) => word(n).charAt(0).toUpperCase() + word(n).slice(1);
// Japanese counts: 「3つ」 up to nine, then 「12件」.
const c = (n) => (n <= 9 ? n + 'つ' : n + '件');

export const WORDS = {
  en: {
    // names
    short: { google: 'Google', apple: 'Apple', microsoft: 'Microsoft', proton: 'Proton', aws: 'AWS', bank: 'Bank' },
    items: {
      phone: 'phone', computer: 'laptop at home', number: 'phone number', inbox: 'email inbox',
      passwords: 'saved passwords', authapp: 'authenticator app', seckey: 'security key',
      notebook: 'password notebook', idcard: 'photo ID', '1password.kit': '1Password Emergency Kit'
    },
    things: { computer: 'Laptop' },
    account: (name) => name + ' account',
    password: (name) => name + ' password',
    codes: (name) => name + ' backup codes',

    // headline and sub
    nothingLost: 'Press the things you might lose.',
    nothingLostSub: 'Lossproof shows which accounts you could still get into.',
    lockedOut: (n) => 'You are locked out of ' + word(n) + (n === 1 ? ' account.' : ' accounts.'),
    moreWait: (n) => (n === 1 ? 'One more opens only after a wait.' : Word(n) + ' more open only after a wait.'),
    haveToWait: (n) => (n === 1 ? 'One account has to wait.' : Word(n) + ' accounts have to wait.'),
    restNow: 'You can still get into the rest right away.',
    everything: 'You can still get into everything.',
    assumes: 'This assumes the most common setup.',
    space: ' ', // between two sentences

    // notes in the hand
    keyNote: (n) => (n === 1 ? '1 account depends on this' : n + ' accounts depend on this'),
    keyWarn: (n) => 'lose this too and ' + (n === 1 ? '1 account is gone' : n + ' accounts are gone'),
    waitNote: (wait) => 'after ' + wait,
    backAfter: (wait) => 'back after ' + wait,
    lostMark: 'lost',

    // the next step
    turnOn: (way) => 'Turn on: ' + way,
    addSeckey: 'Add a security key',
    keepNotebook: 'Keep a password notebook',
    keepKit: 'Keep your 1Password Emergency Kit',
    keepCodes: (name) => 'Keep ' + name + ' backup codes',
    prepare: (text) => 'Prepare: ' + text,
    takeAway: 'Take it away',
    trying: 'You are trying it.',
    moreNow: (n) => (n === 1 ? '1 more opens right away' : n + ' more open right away'),
    moreLater: (n) => (n === 1 ? '1 more opens after a wait' : n + ' more open after a wait'),
    nothingToAdd: 'Nothing you could add would change this scene.',
    opensIt: (name) => 'Opens it without your ' + name + '.',
    opensAll: (n, name) => 'Opens all ' + word(n) + ' without your ' + name + '.',
    opensSome: (m, n, name) => 'Opens ' + word(m) + ' of the ' + word(n) + ' without your ' + name + '.',
    dontKnow: "I don't know",

    // the reason line under the tiles
    reason: (text, missing) => (missing.length
      ? text + '. Missing: ' + missing.join(', ') + '.'
      : /[.?!]$/.test(text) ? text : text + '.'),
    source: 'Source',

    // read aloud
    said: { now: 'open now', later: 'opens after a wait', gone: 'no way in' },
    list: ', ',
    thingSaid: (name, lost, note) =>
      (lost ? name + ', lost. Press to get it back.' : name + '. Press if you lose it.') + (note ? ' ' + note + '.' : ''),

    // the top edge, the picker and the foot
    changeAccounts: 'Change accounts',
    changeAnswers: 'Change answers',
    saveAgent: 'Save for your AI agent',
    saved: 'Saved lossproof.json',
    saveFailed: 'Could not save. Try again.',
    dbFailed: 'This browser could not start the database.',
    pickTitle: 'Which accounts do you use?',
    done: 'Done',
    foot: 'Logos are trademarks of their owners and are used only to name each service.',
    switchTo: '日本語', // the link to the other language, in that language
    switchLang: 'ja'
  },

  ja: {
    short: { google: 'Google', apple: 'Apple', microsoft: 'Microsoft', proton: 'Proton', aws: 'AWS', bank: '銀行' },
    items: {
      phone: 'スマホ', computer: '家のパソコン', number: '電話番号', inbox: 'メールの受信箱',
      passwords: '保存したパスワード', authapp: '認証アプリ', seckey: 'セキュリティキー',
      notebook: 'パスワードのノート', idcard: '顔写真つきの身分証', '1password.kit': '1PasswordのEmergency Kit'
    },
    things: { computer: 'ノートパソコン' },
    account: (name) => name + 'のアカウント',
    password: (name) => name + 'のパスワード',
    codes: (name) => name + 'のバックアップコード',

    nothingLost: 'なくすかもしれない物を押してください。',
    nothingLostSub: 'どのアカウントに入れなくなるかが分かります。',
    lockedOut: (n) => c(n) + 'のアカウントに入れなくなります。',
    moreWait: (n) => 'あと' + c(n) + 'は、待てば入れます。',
    haveToWait: (n) => c(n) + 'のアカウントは、すぐには入れません。',
    restNow: '残りには今すぐ入れます。',
    everything: 'どのアカウントにも入れます。',
    assumes: 'よくある設定を仮に置いた結果です。',
    space: '',

    keyNote: (n) => 'これがないと' + c(n) + 'に入れない',
    keyWarn: (n) => 'これもなくすと' + c(n) + 'に入れない',
    waitNote: (wait) => wait,
    backAfter: (wait) => wait + 'に戻る',
    lostMark: '紛失',

    turnOn: (way) => '設定する: ' + way,
    addSeckey: 'セキュリティキーを足す',
    keepNotebook: 'パスワードをノートに控える',
    keepKit: '1PasswordのEmergency Kitを手元に置く',
    keepCodes: (name) => name + 'のバックアップコードを控える',
    prepare: (text) => '用意する: ' + text,
    takeAway: '外す',
    trying: '試しに足しています。',
    moreNow: (n) => 'あと' + c(n) + '、すぐ入れるようになります',
    moreLater: (n) => 'あと' + c(n) + '、待てば入れるようになります',
    nothingToAdd: '足して変わる物はありません。',
    opensIt: (name) => name + 'がなくても入れます',
    opensAll: (n, name) => name + 'がなくても、' + c(n) + '全部に入れます',
    opensSome: (m, n, name) => name + 'がなくても、' + c(n) + 'のうち' + c(m) + 'に入れます',
    dontKnow: 'わからない',

    reason: (text, missing) => (missing.length
      ? text + '。足りない物: ' + missing.join('、') + '。'
      : /[。?!？！]$/.test(text) ? text : text + '。'),
    source: '出典',

    said: { now: '今すぐ入れる', later: '待てば入れる', gone: '入れない' },
    list: '、',
    thingSaid: (name, lost, note) =>
      (lost ? name + '。なくした状態です。押すと戻ります。' : name + '。なくしたら押してください。') + (note ? note + '。' : ''),

    changeAccounts: 'サービスを選び直す',
    changeAnswers: '答えをやり直す',
    saveAgent: 'AIエージェント用に保存',
    saved: 'lossproof.jsonを保存しました',
    saveFailed: '保存できませんでした。もう一度押してください。',
    dbFailed: 'このブラウザではデータベースを起動できませんでした。',
    pickTitle: '使っているサービスはどれですか?',
    done: '決定',
    foot: 'ロゴは各社の商標です。サービスの名前を示すためだけに使っています。',
    switchTo: 'English',
    switchLang: 'en'
  }
};

export const LANGS = Object.keys(WORDS);
