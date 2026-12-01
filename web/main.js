// The page: the things you might lose, your accounts as logo tiles, and the red pen over the ones you cannot get into.
// It works nothing out itself: web/worker.js runs web/model.js, and the page draws what comes back.
import { PICKABLE, DEFAULT_SERVICES, LOSABLE, cleanServices, cleanAnswers, cleanSkipped } from './model.js';
import { ART, logoMarkup, crossMarkup, clockMarkup } from './art.js';

const STORE_KEY = 'lossproof.web.v1';
const NAMES = new Map(PICKABLE.map((s) => [s.id, s.name]));
const SAID = { now: 'open now', later: 'opens after a wait', gone: 'no way in' };

// ---------------------------------------------------------------------------
// State: saved choices (localStorage), then what the URL asks for
//   ?lost=phone,computer, &answers=google.step:app,inbox:gmail, &services=google,apple,...
// ---------------------------------------------------------------------------
const state = {
  services: [...DEFAULT_SERVICES],
  lost: new Set(),          // not saved
  answers: {},
  skipped: [],
  trying: null,             // the "one thing to add" being tried; not saved
  picked: null              // the tile whose reason is showing
};

function loadSaved() {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return;
    if (Array.isArray(saved.services)) {
      const services = cleanServices(saved.services.filter((x) => typeof x === 'string'));
      if (services.length) state.services = services;
    }
    if (saved.answers && typeof saved.answers === 'object') state.answers = cleanAnswers(state.services, saved.answers);
    if (Array.isArray(saved.skipped)) state.skipped = cleanSkipped(state.services, saved.skipped);
  } catch {
    // unreadable or broken: keep the defaults
  }
}

const params = new URLSearchParams(location.search);
const fromUrl = ['lost', 'answers', 'services'].some((k) => params.has(k));
loadSaved();
if (params.has('services')) {
  const services = cleanServices(params.get('services').split(','));
  if (services.length) state.services = services;
}
for (const thing of (params.get('lost') || '').split(',')) {
  if (LOSABLE.includes(thing)) state.lost.add(thing);
}
if (params.has('answers')) {
  const raw = {};
  for (const pair of params.get('answers').split(',')) {
    const [id, value] = pair.split(':');
    if (id && value) raw[id] = value;
  }
  state.answers = cleanAnswers(state.services, raw);
  state.skipped = [];
}

function save() {
  if (fromUrl) return; // a link for checking: do not overwrite what the person chose
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({
      services: state.services, answers: state.answers, skipped: state.skipped
    }));
  } catch {
    // storage blocked: nothing to do
  }
}

const $ = (id) => document.getElementById(id);
const ui = {
  page: document.querySelector('.page'),
  head: $('head'),
  headline: $('headline'),
  sub: $('sub'),
  things: $('things'),
  grid: $('grid'),
  reason: $('reason'),
  next: $('next'),
  changeAccounts: $('change-accounts'),
  changeAnswers: $('change-answers'),
  saveAgent: $('save-agent'),
  picker: $('picker'),
  all: $('all'),
  done: $('done')
};

// ---------------------------------------------------------------------------
// The database: in a worker (web/worker.js), loaded in the background
// ---------------------------------------------------------------------------
function startRemote() {
  const pending = new Map();
  let nextId = 0;
  let broken = null;
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const breakAll = (err) => {
    broken ??= err;
    for (const { reject } of pending.values()) reject(broken);
    pending.clear();
    worker.terminate();
  };
  worker.addEventListener('message', (event) => {
    const { id, ok, value, error } = event.data || {};
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (ok) p.resolve(value);
    else p.reject(new Error(error));
  });
  worker.addEventListener('error', (event) => {
    event.preventDefault();
    breakAll(new Error('The worker did not start: ' + (event.message || 'script error')));
  });
  worker.addEventListener('messageerror', () => breakAll(new Error('A reply from the worker could not be read')));
  const call = (type, args) => new Promise((resolve, reject) => {
    if (broken) {
      reject(broken);
      return;
    }
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, type, ...args });
  });
  return {
    open: () => call('open'),
    quick: (input) => call('quick', { input }),
    result: (input) => call('result', { input }),
    export: (input) => call('export', { input })
  };
}

let remote = null;
let dbFailed = false;
let saving = false; // the file for an AI agent is being made, or its message is showing

function failDb(err) {
  console.error('[lossproof] the database did not work', err);
  if (dbFailed) return;
  dbFailed = true;
  ui.head.classList.remove('busy');
  ui.headline.textContent = 'This browser could not start the database.';
  ui.sub.textContent = '';
  ui.next.textContent = '';
  ui.saveAgent.disabled = true;
}

const dbReady = (async () => {
  remote = startRemote();
  await remote.open();
})();
dbReady.catch(failDb);

// The last result, and the one being worked out. The last one stays on screen until the new one arrives.
let current = null;
let currentScene = null; // sceneKey of what is on screen
let computeToken = 0;

/** What changes the result, other than the picked tile (the same fields as the cache key in web/model.js). */
const sceneKey = (input) => JSON.stringify([input.services, input.lost, input.answers, input.skipped, input.trying && input.trying.id]);

// A new scene is drawn first from the default answers alone ('quick'), then again from the full result,
// which adds the next question and what is assumed. A reply for an older request is dropped.
async function compute({ busy = true } = {}) {
  const token = ++computeToken;
  if (busy) ui.head.classList.add('busy');
  try {
    await dbReady;
  } catch {
    return; // failDb shows the message
  }
  const input = {
    services: state.services,
    lost: [...state.lost],
    answers: state.answers,
    skipped: state.skipped,
    trying: state.trying,
    picked: state.picked
  };
  const scene = sceneKey(input);
  try {
    let r = scene === currentScene ? null : await remote.quick(input);
    if (r && !show(r, scene, token)) return;
    if (!r || r.partial) {
      r = await remote.result(input);
      show(r, scene, token);
    }
  } catch (err) {
    if (token === computeToken) failDb(err);
  }
}

/** Draw a reply unless a newer request was made since. */
function show(r, scene, token) {
  if (token !== computeToken || dbFailed) return false;
  current = r;
  currentScene = scene;
  ui.head.classList.remove('busy');
  render();
  return true;
}

// ---------------------------------------------------------------------------
// Result to DOM. Elements are kept per id, so the pen only draws what changed.
// ---------------------------------------------------------------------------
function render() {
  const r = current;
  ui.headline.textContent = r.headline;
  ui.sub.textContent = r.sub;
  ui.changeAnswers.hidden = Object.keys(state.answers).length === 0;
  renderThings(r.things);
  renderTiles(r.accounts);
  renderReason(r);
  // the next step comes with the full result; until then the last one stays, so nothing jumps
  ui.next.setAttribute('aria-busy', String(!!r.partial));
  if (!r.partial) renderNext(r);
}

/** Move children into this order, touching only what is out of place. */
function place(parent, els) {
  els.forEach((el, i) => {
    if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] ?? null);
  });
  while (parent.children.length > els.length) parent.lastElementChild.remove();
}

const thingEls = new Map();
function thingEl(t) {
  const kept = thingEls.get(t.id);
  if (kept && kept.dataset.art === t.art) return kept;
  const el = document.createElement(t.canLose ? 'button' : 'div');
  el.className = 'item';
  el.dataset.art = t.art;
  el.innerHTML = ART[t.art] + '<span class="name"><span></span></span>'
    + (t.canLose ? '<span class="lostmark hand" aria-hidden="true">lost</span>' : '')
    + '<span class="keynote hand"></span><span class="waitnote hand"></span>';
  if (t.canLose) {
    el.type = 'button';
    el.addEventListener('click', () => toggleLost(t.id));
  }
  thingEls.set(t.id, el);
  return el;
}

function paintLost(el, name, lost, note) {
  el.classList.toggle('lost', lost);
  el.setAttribute('aria-pressed', String(lost));
  el.setAttribute('aria-label', (lost ? name + ', lost. Press to get it back.' : name + '. Press if you lose it.') + (note ? ' ' + note + '.' : ''));
}

function renderThings(list) {
  place(ui.things, list.map((t) => {
    const el = thingEl(t);
    el.querySelector('.name span').textContent = t.name;
    el.querySelector('.keynote').textContent = t.note ?? '';
    el.querySelector('.waitnote').textContent = t.wait ?? '';
    el.classList.toggle('key', t.keystone);
    el.classList.toggle('warn', !!t.warn); // the note says what losing it would do, in red
    if (t.canLose) paintLost(el, t.name, t.lost, t.note);
    return el;
  }));
}

const tiles = new Map();
function tileEl(id) {
  const kept = tiles.get(id);
  if (kept) return kept;
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'svc';
  el.innerHTML = `<span class="sq">${logoMarkup(id)}${crossMarkup(id)}${clockMarkup(id)}</span>`
    + '<span class="label"><span></span></span><span class="note hand"></span><span class="keynote hand"></span>';
  el.setAttribute('aria-controls', 'reason');
  el.addEventListener('click', () => pick(id));
  tiles.set(id, el);
  return el;
}

/** @param {{ id: string, name: string, status?: string, note?: string|null, keystone?: string|null }[]} list */
function renderTiles(list) {
  place(ui.grid, list.map((a) => {
    const el = tileEl(a.id);
    el.querySelector('.label span').textContent = a.name;
    el.querySelector('.note').textContent = a.note ?? '';
    el.querySelector('.keynote').textContent = a.keystone ?? '';
    el.classList.toggle('key', !!a.keystone);
    el.setAttribute('aria-expanded', String(state.picked === a.id));
    el.setAttribute('aria-label', [a.name, a.status && SAID[a.status], a.note, a.keystone].filter(Boolean).join(', '));
    return el;
  }));
  // the pen draws the new marks one tile after another
  let k = 0;
  for (const a of list) {
    const el = tiles.get(a.id);
    const draws = (a.status === 'gone' || a.status === 'later') && el.dataset.st !== a.status;
    setStatus(el, a.status, draws ? 70 * k++ : 0);
  }
}

const timers = new WeakMap();
function setStatus(el, st, delay) {
  const prev = el.dataset.st;
  if (!st || prev === st) return;
  el.dataset.st = st;
  clearTimeout(timers.get(el));
  el.classList.remove('gone', 'later', 'settled', 'erasing-gone', 'erasing-later');
  if (prev === 'gone' || prev === 'later') el.classList.add('erasing-' + prev);
  const marked = st === 'gone' || st === 'later';
  if (marked) {
    el.style.setProperty('--d', delay + 'ms');
    void el.offsetWidth; // start the strokes again
    el.classList.add(st);
  }
  timers.set(el, setTimeout(() => {
    el.classList.remove('erasing-gone', 'erasing-later');
    if (marked) el.classList.add('settled');
  }, marked ? delay + 700 : 170));
}

function renderReason(r) {
  ui.reason.textContent = '';
  const a = state.picked && r.reason && r.reason.text ? r.accounts.find((x) => x.id === state.picked) : null;
  if (!a) return;
  const name = document.createElement('b');
  name.textContent = a.name + ': ';
  ui.reason.append(name, r.reason.text);
  if (r.reason.source) {
    const link = document.createElement('a');
    link.href = r.reason.source;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Source';
    ui.reason.append(' ', link);
  }
}

function button(className, text, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

function renderNext(r) {
  const hadFocus = ui.next.contains(document.activeElement);
  ui.next.textContent = '';
  const q = r.question;
  if (q) {
    const text = document.createElement('p');
    text.className = 'q';
    text.textContent = q.text;
    const opts = document.createElement('div');
    opts.className = 'opts';
    for (const [value, label] of q.options) {
      opts.append(button('opt', label, () => {
        state.answers = { ...state.answers, [q.id]: value };
        save();
        compute();
      }));
    }
    opts.append(button('opt skip', "I don't know", () => {
      if (!state.skipped.includes(q.id)) state.skipped = [...state.skipped, q.id];
      save();
      compute();
    }));
    ui.next.append(text, opts);
  } else if (r.add) {
    const a = r.add;
    if (a.candidate) {
      ui.next.append(button('add' + (a.trying ? ' taken' : ''), a.label, () => {
        state.trying = a.trying ? null : a.candidate;
        compute();
      }));
    }
    if (a.note) {
      const note = document.createElement('span');
      note.className = 'hint';
      note.textContent = a.note;
      ui.next.append(note);
    }
  }
  if (hadFocus) ui.next.querySelector('button')?.focus();
}

// ---------------------------------------------------------------------------
// What the person does
// ---------------------------------------------------------------------------
function toggleLost(id) {
  if (state.lost.has(id)) state.lost.delete(id);
  else state.lost.add(id);
  const el = thingEls.get(id);
  paintLost(el, el.querySelector('.name span').textContent, state.lost.has(id), '');
  compute();
}

function pick(id) {
  state.picked = state.picked === id ? null : id;
  for (const [tid, el] of tiles) el.setAttribute('aria-expanded', String(tid === state.picked));
  if (!state.picked) ui.reason.textContent = '';
  else compute({ busy: false });
}

ui.changeAnswers.addEventListener('click', () => {
  state.answers = {};
  state.skipped = [];
  state.trying = null;
  save();
  compute();
});

// The graph with the answers written in, as a JSON file for an AI agent (src/core/portable.js).
const SAVE_LABEL = ui.saveAgent.textContent;
ui.saveAgent.addEventListener('click', async () => {
  if (saving || dbFailed) return;
  saving = true;
  ui.saveAgent.disabled = true;
  let said;
  try {
    await dbReady;
    const data = await remote.export({ services: state.services, answers: state.answers, skipped: state.skipped });
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lossproof.json';
    document.body.append(a);
    a.click();
    a.remove();
    // revoked on the next turn, after the click has started the download
    setTimeout(() => URL.revokeObjectURL(url), 0);
    said = 'Saved lossproof.json';
  } catch (err) {
    console.error('[lossproof] could not save the file for an AI agent', err);
    said = 'Could not save. Try again.';
  }
  ui.saveAgent.textContent = said;
  setTimeout(() => {
    ui.saveAgent.textContent = SAVE_LABEL;
    saving = false;
    ui.saveAgent.disabled = dbFailed;
  }, 4000);
});

// ---------------------------------------------------------------------------
// Change accounts: every service as a tile; Done works it out again
// ---------------------------------------------------------------------------
let choosing = new Set();
const pickTiles = PICKABLE.map(({ id, name }) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'svc';
  b.innerHTML = `<span class="sq">${logoMarkup(id)}</span><span class="label"><span></span></span>`;
  b.querySelector('.label span').textContent = name;
  b.addEventListener('click', () => {
    if (choosing.has(id)) choosing.delete(id);
    else choosing.add(id);
    paintPicker();
  });
  ui.all.append(b);
  return [id, b];
});

function paintPicker() {
  for (const [id, b] of pickTiles) {
    b.classList.toggle('off', !choosing.has(id));
    b.setAttribute('aria-pressed', String(choosing.has(id)));
  }
  ui.done.disabled = !choosing.size;
}

ui.changeAccounts.addEventListener('click', () => {
  choosing = new Set(state.services);
  paintPicker();
  ui.picker.hidden = false;
  ui.page.inert = true;
  document.body.style.overflow = 'hidden';
  pickTiles[0][1].focus();
});

function closePicker() {
  if (!choosing.size) return;
  ui.picker.hidden = true;
  ui.page.inert = false;
  document.body.style.overflow = '';
  ui.changeAccounts.focus();
  const next = cleanServices([...choosing]);
  if (next.join() === state.services.join()) return;
  state.services = next;
  state.answers = cleanAnswers(next, state.answers);
  state.skipped = cleanSkipped(next, state.skipped);
  state.trying = null;
  state.picked = null;
  ui.reason.textContent = '';
  save();
  compute();
}
ui.done.addEventListener('click', closePicker);
ui.picker.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePicker();
});

// The tiles are known before the database is ready; the rest comes with the first result.
renderTiles(state.services.map((id) => ({ id, name: NAMES.get(id) ?? id })));
compute();
