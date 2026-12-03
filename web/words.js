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
    atWorst: (headline) => 'At worst, ' + headline.charAt(0).toLowerCase() + headline.slice(1),

    // notes in the hand
    // numbers as words: the hand's 1 reads as a capital I
    keyNote: (n) => (n === 1 ? 'one account depends on this' : word(n) + ' accounts depend on this'),
    keyWarn: (n) => 'lose this too and ' + (n === 1 ? 'one account is gone' : word(n) + ' accounts are gone'),
    waitNote: (wait) => 'after ' + wait,
    backAfter: (wait) => 'back after ' + wait,
    lostMark: 'lost',

    // the "if" rows: what would be true, and the sentence it goes into
    ifsTitle: 'Press what is true for you.',
    showMore: 'Show more',
    ifAnswer: (cond) => 'If ' + cond,
    ifHave: (cond) => 'If ' + cond,
    haveSeckey: 'you have added a security key',
    haveCodes: (name) => 'you have kept ' + name + ' backup codes',
    haveKit: 'you have kept your 1Password Emergency Kit',
    haveNotebook: 'you have kept a password notebook',
    // the service is named when the way's label does not name it
    haveWay: (label, service) => 'you have turned on' + (service ? ' for ' + service : '') + ': ' + label,
    havePrepared: (name) => 'you have prepared: ' + name,
    havePerson: (name) => 'you have a ' + name, // someone who can help, such as an emergency contact

    // the reason line under the tiles
    reason: (text, missing) => (missing.length
      ? text + '. Missing: ' + missing.join(', ') + '.'
      : /[.?!]$/.test(text) ? text : text + '.'),
    source: 'Source',
    // the paths behind a tile not open right away: a sentence, one row per way in, each arrow meaning "needs"
    waysStopped: (name, n) => (n === 1
      ? 'There is one way into ' + name + ', and it is stopped.'
      : 'There are ' + word(n) + ' ways into ' + name + '. All of them are stopped.'),
    opensAfterWait: (name) => name + ' opens only after a wait.',
    lostEnd: '(lost)',
    missingEnd: '(not set up)',
    closedEnd: '(no way in)',
    ended: (name, end) => name + ' ' + end,
    arrow: '→',
    arrows: 'Each arrow means "needs".',
    showQuery: 'Show the query behind this',
    hideQuery: 'Hide the query',
    queryNote: 'One Cypher statement on Relate. An AI agent can run the same statement over MCP.',

    // read aloud
    said: { now: 'open now', later: 'opens after a wait', gone: 'no way in', closer: 'needs something else too' },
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
    atWorst: (headline) => '最悪の場合、' + headline,

    keyNote: (n) => 'これがないと' + c(n) + 'に入れない',
    keyWarn: (n) => 'これもなくすと' + c(n) + 'に入れない',
    waitNote: (wait) => wait,
    backAfter: (wait) => wait + 'に戻る',
    lostMark: '紛失',

    ifsTitle: 'あてはまる物を押してください。',
    showMore: 'ほかの条件も見る',
    ifAnswer: (cond) => 'もし' + cond + 'なら',
    ifHave: (cond) => 'もし' + cond,
    haveSeckey: 'セキュリティキーを登録していたら',
    haveCodes: (name) => name + 'のバックアップコードを控えていたら',
    haveKit: '1PasswordのEmergency Kitを手元に置いていたら',
    haveNotebook: 'パスワードをノートに控えていたら',
    haveWay: (label, service) => (service ? service + 'で' : '') + '「' + label + '」を設定していたら',
    havePrepared: (name) => name + 'を用意していたら',
    havePerson: (name) => name + 'がいたら',

    reason: (text, missing) => (missing.length
      ? text + '。足りない物: ' + missing.join('、') + '。'
      : /[。?!？！]$/.test(text) ? text : text + '。'),
    source: '出典',
    waysStopped: (name, n) => (n === 1
      ? name + 'に入る方法は1つで、止まっています。'
      : name + 'に入る方法は' + c(n) + 'あります。どれも止まっています。'),
    opensAfterWait: (name) => name + 'は待てば入れます。',
    lostEnd: '(紛失)',
    missingEnd: '(持っていない)',
    closedEnd: '(入る方法がない)',
    ended: (name, end) => name + end,
    arrow: '→',
    arrows: '矢印は「これが要る」の意味です。',
    showQuery: 'この答えを出した問い合わせを見る',
    hideQuery: '問い合わせを閉じる',
    queryNote: 'Relateへの問い合わせ1文です。AIエージェントも、MCPから同じ文を実行できます。',

    said: { now: '今すぐ入れる', later: '待てば入れる', gone: '入れない', closer: 'これだけでは足りない' },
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
