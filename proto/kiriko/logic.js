// State logic. Ways in come from the Glass sample (security key ways) and the Narrow sample
// (ways that depend on how you sign in). Unanswered questions are tried with every answer.

// Pick screen: every service, in the order shown (4 columns x 5 rows).
export const SERVICES = ['Google', 'Apple', 'Microsoft', 'Proton', 'GitHub', 'AWS', '1Password', 'Bitwarden', 'Slack', 'Dropbox', 'Discord', 'X', 'Facebook', 'Instagram', 'PayPal', 'Telegram', 'LINE', 'WhatsApp', 'Signal', 'Bank'];
export const DEFAULT_CHOSEN = ['Google', 'Apple', 'Microsoft', 'GitHub', '1Password', 'Slack', 'Bank'];

// The services this prototype knows the ways into.
const ACCOUNT_OF = { Google: 'google', Apple: 'apple', Microsoft: 'microsoft', GitHub: 'github', '1Password': 'onepassword', Slack: 'slack', Bank: 'bank' };
const ACCOUNTS = ['google', 'apple', 'microsoft', 'github', 'onepassword', 'slack', 'bank'];

export const NAME = { onepassword: '1Password', google: 'Google', apple: 'Apple', github: 'GitHub', bank: 'Bank', microsoft: 'Microsoft', slack: 'Slack' };

// Front (0) to back (3).
export const PANES = [['onepassword'], ['google', 'apple'], ['github', 'bank'], ['microsoft', 'slack']];

export const QUESTIONS = [
  { id: 'google', text: 'After your password, what does Google ask for?', needs: 'google',
    options: [['text', 'A code by text'], ['app', 'A code from an authenticator app'], ['key', 'A security key']] },
  { id: 'inbox', text: 'Where do your password reset emails arrive?', needs: null,
    options: [['gmail', 'Gmail'], ['outlook', 'Outlook'], ['icloud', 'iCloud Mail']] },
  { id: 'passwords', text: 'Where are your passwords saved?', needs: null,
    options: [['onepassword', '1Password'], ['google', 'Google Password Manager'], ['icloud', 'iCloud Keychain']] },
  { id: 'github', text: 'After your password, what does GitHub ask for?', needs: 'github',
    options: [['app', 'A code from an authenticator app'], ['text', 'A code by text'], ['key', 'A security key']] }
];

export const LOOK = {
  now: { word: 'open now', sc: '#006e8a', dot: '#006e8a', fg: '#0e1b3d', td: 'none' },
  later: { word: 'after a wait', sc: '#9a5200', dot: 'linear-gradient(90deg, #9a5200 50%, rgba(255, 255, 255, 0) 50%)', fg: '#0e1b3d', td: 'none' },
  gone: { word: 'no way in', sc: '#5b6680', dot: 'rgba(255, 255, 255, 0)', fg: '#3d4b6e', td: 'line-through' },
  depends: { word: 'it depends', sc: '#3d4b6e', dot: 'radial-gradient(circle, #3d4b6e 0 2px, rgba(255, 255, 255, 0) 2.5px)', fg: '#0e1b3d', td: 'none' }
};

const INBOX = { gmail: 'Gmail', outlook: 'Outlook', icloud: 'iCloud Mail' };
const SECOND = { text: 'number', app: 'authapp', key: 'seckey' };

// Status of every account for what you hold and one full set of answers.
// held: { phone, computer, seckey }. Your ID and the passwords you remember are always there.
export function solve(held, c) {
  const W = {
    number: [{ n: ['phone'] }, { n: ['idcard'], slow: true }],
    authapp: [{ n: ['phone'] }, { n: ['google'], slow: true }],
    onepassword: [{ n: ['phone', 'pw'] }, { n: ['computer', 'pw'] }],
    google: [{ n: ['phone'] }, { n: ['computer'] }, { n: ['pw', SECOND[c.google]] }, { n: ['pw', 'seckey'] }],
    apple: [{ n: ['phone'] }, { n: ['computer'] }, { n: ['pw', 'number'] }],
    passwords: [{ n: [{ onepassword: 'onepassword', google: 'google', icloud: 'apple' }[c.passwords]] }],
    inbox: [{ n: [{ gmail: 'google', outlook: 'microsoft', icloud: 'apple' }[c.inbox]] }],
    github: [{ n: ['phone'] }, { n: ['computer'] }, { n: ['passwords', SECOND[c.github]] }, { n: ['inbox', SECOND[c.github]] },
      { n: ['passwords', 'seckey'] }, { n: ['inbox', 'seckey'] }],
    bank: [{ n: ['phone'] }, { n: ['passwords', 'number'] }, { n: ['idcard'], slow: true }],
    microsoft: [{ n: ['phone'] }, { n: ['computer'] }, { n: ['pw', 'inbox'] }],
    slack: [{ n: ['phone'] }, { n: ['computer'] }, { n: ['inbox'] }]
  };
  const ids = Object.keys(W);
  const grow = (set, slow) => {
    let changed = true;
    while (changed) {
      changed = false;
      for (const id of ids) {
        if (set.has(id)) continue;
        if (W[id].some((w) => (slow || !w.slow) && w.n.every((x) => set.has(x)))) { set.add(id); changed = true; }
      }
    }
    return set;
  };
  const start = new Set(['idcard', 'pw'].concat(['phone', 'computer', 'seckey'].filter((k) => held[k])));
  const now = grow(new Set(start), false);
  const later = grow(new Set(now), true);
  const out = {};
  for (const id of ids) out[id] = now.has(id) ? 'now' : later.has(id) ? 'later' : 'gone';
  return out;
}

// Every full set of answers that fits what has been answered so far.
function combos(answers) {
  let list = [Object.assign({}, answers)];
  for (const q of QUESTIONS) {
    if (answers[q.id]) continue;
    const next = [];
    for (const c of list) for (const o of q.options) next.push(Object.assign({}, c, { [q.id]: o[0] }));
    list = next;
  }
  return list;
}

export function why(id, answers) {
  const depends = 'It depends on how you sign in.';
  switch (id) {
    case 'onepassword': return '1Password opens on a device where it is already set up. A new device needs your Emergency Kit.';
    case 'apple': return 'Apple asks for your password, then a code sent to your phone number.';
    case 'bank': return 'Your bank app is on your phone. Without it, you visit a branch with your ID (assumed).';
    case 'google':
      if (!answers.google) return depends;
      return { text: 'Google asks for your password, then a code sent to your phone number.',
        app: 'Google asks for your password, then a code from the authenticator app on your phone.',
        key: 'Google asks for your password, then your security key.' }[answers.google];
    case 'github':
      if (!answers.github) return depends;
      return { app: 'GitHub asks for a saved password or a reset email, then a code from the authenticator app.',
        text: 'GitHub asks for a saved password or a reset email, then a code sent to your phone number.',
        key: 'GitHub asks for a saved password or a reset email, then your security key.' }[answers.github];
    case 'microsoft':
      return answers.inbox ? 'Microsoft asks for your password, then a code sent to your ' + INBOX[answers.inbox] + '.' : depends;
    case 'slack':
      return answers.inbox ? 'Slack sends a sign-in code to your ' + INBOX[answers.inbox] + '.' : depends;
    default: return '';
  }
}

const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
const num = (n) => NUM[n].toLowerCase();

// Everything the result screen shows.
// state: { held, answers, skipped, chosen (array of service names), picked }
export function view(state) {
  const { held, answers, skipped, picked } = state;
  const chosen = new Set(state.chosen.map((s) => ACCOUNT_OF[s]).filter(Boolean));
  const shown = ACCOUNTS.filter((id) => chosen.has(id));

  const results = combos(answers).map((c) => ({ c, s: solve(held, c) }));
  const status = {};
  for (const id of shown) {
    const seen = ['now', 'later', 'gone'].filter((st) => results.some((r) => r.s[id] === st));
    status[id] = seen.length === 1 ? seen[0] : 'depends';
  }
  const goneCounts = results.map((r) => shown.filter((id) => r.s[id] === 'gone').length);
  const lo = Math.min(...goneCounts);
  const hi = Math.max(...goneCounts);
  const count = (st) => shown.filter((id) => status[id] === st).length;
  const now = count('now');
  const later = count('later');
  const depends = count('depends') > 0;

  let headline;
  if (lo !== hi) {
    headline = lo === 0
      ? 'Up to ' + num(hi) + (hi === 1 ? ' account drifts' : ' accounts drift') + ' out of reach.'
      : NUM[lo] + ' to ' + num(hi) + ' accounts drift out of reach.';
  } else {
    headline = lo ? NUM[lo] + (lo === 1 ? ' account drifts' : ' accounts drift') + ' out of reach.'
      : later ? NUM[later] + (later === 1 ? ' account has' : ' accounts have') + ' to wait.'
      : 'Everything is within reach.';
  }
  const counts = depends
    ? now + ' open now. The rest depends on how you sign in.'
    : now + ' open now, ' + later + ' after a wait, ' + lo + ' with no way in.';

  // How many shown accounts a question can flip: status differs between two answers to it, all else equal.
  const impact = (q) => {
    const flipped = new Set();
    for (const r of results) {
      for (const o of q.options) {
        if (o[0] === r.c[q.id]) continue;
        const s2 = solve(held, Object.assign({}, r.c, { [q.id]: o[0] }));
        for (const id of shown) if (s2[id] !== r.s[id]) flipped.add(id);
      }
    }
    return flipped.size;
  };
  const ranked = QUESTIONS
    .filter((q) => !answers[q.id] && !skipped[q.id] && (!q.needs || chosen.has(q.needs)))
    .map((q) => ({ q, n: impact(q) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  const top = ranked[0];

  // a security key: accounts that open now for sure with it, minus without
  const keyed = combos(answers).map((c) => solve(Object.assign({}, held, { seckey: true }), c));
  const surelyNowWithKey = shown.filter((id) => keyed.every((s) => s[id] === 'now')).length;
  const gain = surelyNowWithKey - now;

  return {
    status,
    headline,
    counts,
    question: top ? {
      id: top.q.id,
      text: top.q.text,
      options: top.q.options,
      note: top.n === 1 ? 'Changes 1 account.' : 'Changes up to ' + top.n + ' accounts.'
    } : null,
    keyLabel: held.seckey ? 'Take the security key away' : 'Add a security key',
    keyNote: held.seckey ? 'You are trying it with a security key.' : gain > 0 ? (gain === 1 ? '1 more opens right away' : gain + ' more open right away') : 'It would change nothing in this scene.',
    panes: PANES.map((ids) => {
      const mine = ids.filter((id) => chosen.has(id));
      const allGone = (r) => mine.every((id) => r.s[id] === 'gone');
      const always = mine.length > 0 && results.every(allGone);
      const sometimes = mine.length > 0 && results.some(allGone);
      return {
        ids: mine,
        fade: always ? 1 : sometimes ? 0.5 : 0,
        reason: mine.includes(picked) ? why(picked, answers) : ''
      };
    })
  };
}
