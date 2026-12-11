// The page: the things you might lose, your accounts as logo tiles, and the red pen over the ones you cannot get into.
// It works nothing out itself: web/worker.js runs web/model.js, and the page draws what comes back.
import { PICKABLE, DEFAULT_SERVICES, LOSABLE, cleanServices, cleanAnswers, cleanHave, shortName } from './model.js';
import { ART, logoMarkup, crossMarkup, clockMarkup, jitter } from './art.js';
import { WORDS, LANGS } from './words.js';
import { layoutPaths } from './graph.js';

const STORE_KEY = 'lossproof.web.v1';

// ---------------------------------------------------------------------------
// State: saved choices (localStorage), then what the URL asks for
//   ?lost=phone,computer, &answers=google.step:app,inbox:gmail, &have=seckey,google.codes, &services=google,apple,...,
//   &lang=ja
// The language is decided by the script at the top of web/index.html (?lang=, saved, browser) and read from <html lang>.
// ---------------------------------------------------------------------------
const state = {
  services: [...DEFAULT_SERVICES],
  lost: new Set(),          // not saved
  answers: {},              // the "if" rows pressed for a question: question id -> answer id
  have: [],                 // the "if" rows pressed for something set up or kept: its id
  picked: null,             // the tile whose reason is showing
  lang: LANGS.includes(document.documentElement.lang) ? document.documentElement.lang : 'en'
};
const words = () => WORDS[state.lang];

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
    if (Array.isArray(saved.have)) state.have = cleanHave(state.services, saved.have);
    // an older save may also carry `skipped`: it is not read any more
  } catch {
    // unreadable or broken: keep the defaults
  }
}

const params = new URLSearchParams(location.search);
const fromUrl = ['lost', 'answers', 'have', 'services'].some((k) => params.has(k));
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
  state.have = []; // the link says how things are set up: nothing saved is added to it
}
if (params.has('have')) state.have = cleanHave(state.services, params.get('have').split(','));

function save() {
  if (fromUrl) return; // a link for checking: do not overwrite what the person chose
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({
      services: state.services, answers: state.answers, have: state.have, lang: state.lang
    }));
  } catch {
    // storage blocked: nothing to do
  }
}

/** Keep the language even on a link for checking, leaving the rest of what is saved as it is. */
function saveLang() {
  if (!fromUrl) return save();
  try {
    let saved = JSON.parse(window.localStorage.getItem(STORE_KEY) || '{}');
    if (!saved || typeof saved !== 'object') saved = {};
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ ...saved, lang: state.lang }));
  } catch {
    // storage blocked or broken: nothing to do
  }
}

const $ = (id) => document.getElementById(id);
const ui = {
  page: document.querySelector('.page'),
  head: $('head'),
  headline: $('headline'),
  sub: $('sub'),
  board: $('board'),
  things: $('things'),
  grid: $('grid'),
  reason: $('reason'),
  next: $('next'),
  changeAccounts: $('change-accounts'),
  changeAnswers: $('change-answers'),
  saveAgent: $('save-agent'),
  lang: $('lang'),
  picker: $('picker'),
  all: $('all'),
  done: $('done')
};

// ---------------------------------------------------------------------------
// Japanese breaks only between phrases: BudouX (loaded the first time Japanese is shown) joins them with
// zero-width spaces, and the CSS keeps the rest together. Without it the text goes in as it is.
// ---------------------------------------------------------------------------
let phrases = null; // a BudouX parser
let phrasesLoading = null;

function loadPhrases() {
  phrasesLoading ??= Promise.all([import('budoux/parser'), import('budoux/ja')])
    .then(([{ Parser }, { model }]) => {
      phrases = new Parser(model);
      if (state.lang === 'ja') paintWords();
    })
    .catch((err) => console.warn('[lossproof] BudouX did not load; Japanese breaks anywhere', err));
}

/** Text as it goes into the page: Japanese with its phrase breaks marked. */
const fit = (text) => (state.lang === 'ja' && phrases && text ? phrases.parse(text).join('\u200b') : text);
/**
 * Put a sentence into an element, always as text. In the Japanese hand the digits are set in the text face
 * (a hand-drawn 1 reads as a stroke), so they go into <span class="num">.
 */
const put = (el, text) => {
  const s = fit(text);
  if (state.lang !== 'ja' || !el.classList.contains('hand') || !/\d/.test(s)) {
    el.textContent = s;
    return;
  }
  el.replaceChildren(...s.split(/(\d+)/).filter(Boolean).map((part) => {
    if (!/^\d+$/.test(part)) return document.createTextNode(part);
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = part;
    return num;
  }));
};

/** Everything the page writes in its current language, and the last result. The fixed words are in web/index.html. */
function paintWords() {
  const w = words();
  document.documentElement.lang = state.lang;
  window.lossproofFonts?.(state.lang); // the Japanese faces, the first time Japanese is shown (web/index.html)
  for (const [id, b] of pickTiles) b.querySelector('.label span').textContent = shortName(id, state.lang);
  for (const el of thingEls.values()) {
    const mark = el.querySelector('.lostmark');
    if (mark) mark.textContent = w.lostMark;
  }
  if (dbFailed) put(ui.headline, w.dbFailed);
  else if (current && shownLang === state.lang) render();
}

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
    // a request replaced by a newer one comes back ok with no value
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

// Two workers, each with its own database, so a full result being worked out never holds up a quick one.
// The one for full results and the export starts with the first full result, after the first quick one is drawn.
let remote = null;
let full = null;
const fullRemote = () => (full ??= startRemote());
let dbFailed = false;
let saving = false; // the file for an AI agent is being made, or its message is showing

function failDb(err) {
  console.error('[lossproof] the database did not work', err);
  if (dbFailed) return;
  dbFailed = true;
  ui.head.classList.remove('busy');
  stopCount();
  put(ui.headline, words().dbFailed);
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
let shownLang = null; // the language of current
let computeToken = 0;
// What each row really saves is costly to work out, so a few are asked for until "Show more" is pressed;
// from then on every row is, scene after scene.
const FIRST_ROWS = 3;
let allRows = false;
const seen = new Map(); // full results by scene and picked tile
const SEEN_MOST = 60;

/** What changes the result, other than the picked tile (the same fields as the cache key in web/model.js). */
const sceneKey = (input) => JSON.stringify([input.services, input.lost, input.answers, input.have, input.lang, input.rows]);
/** What the workers are asked, from the state as it is now. */
const inputNow = () => ({
  services: state.services,
  lost: [...state.lost],
  answers: state.answers,
  have: state.have,
  picked: state.picked,
  lang: state.lang,
  rows: allRows ? null : FIRST_ROWS
});

// A new scene is drawn first from a quick search for the worst answers ('quick'), then again from the full result,
// which searches further and adds the "if" rows. A reply for an older request is dropped.
async function compute({ busy = true } = {}) {
  const token = ++computeToken;
  if (busy) ui.head.classList.add('busy');
  try {
    await dbReady;
  } catch {
    return; // failDb shows the message
  }
  const input = inputNow();
  const scene = sceneKey(input);
  // a full result seen before is drawn at once, with no quick one in between
  const key = scene + '|' + (input.picked ?? '');
  if (seen.has(key)) {
    show(seen.get(key), scene, token);
    return;
  }
  try {
    const quick = scene === currentScene ? null : await remote.quick(input);
    if (quick && !show(quick, scene, token)) return;
    // asked for only now: on a busy machine two workers starting together slow the first drawing
    const r = await fullRemote().result(input);
    if (!r) return; // replaced by a newer request
    if (seen.size >= SEEN_MOST) seen.clear();
    seen.set(key, r);
    show(r, scene, token);
  } catch (err) {
    if (token === computeToken) failDb(err);
  }
}

/** Draw a reply unless a newer request was made since. */
function show(r, scene, token) {
  if (token !== computeToken || dbFailed) return false;
  current = r;
  currentScene = scene;
  shownLang = state.lang; // no newer request, so no change of language since this one
  ui.head.classList.remove('busy');
  render();
  return true;
}

// ---------------------------------------------------------------------------
// Result to DOM. Elements are kept per id, so the pen only draws what changed.
// ---------------------------------------------------------------------------
function render() {
  const r = current;
  ui.changeAnswers.hidden = Object.keys(state.answers).length === 0 && state.have.length === 0;
  renderThings(r.things);
  const plan = renderTiles(r.accounts);
  writeHead(r, plan);
  if (framing && plan.size) frame();
  framing = false;
  renderReason(r);
  // the rows come with the full result; until then the last ones stay, so nothing jumps (with nothing lost, none)
  ui.next.setAttribute('aria-busy', String(!!r.partial));
  if (!state.lost.size) renderIfs([], false);
  else if (!r.partial) renderIfs(r.ifs, r.more);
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
    + (t.canLose ? '<span class="lostmark hand" aria-hidden="true"></span>' : '')
    + '<span class="keynote hand"></span><span class="waitnote hand"></span>';
  const mark = el.querySelector('.lostmark');
  if (mark) mark.textContent = words().lostMark;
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
  el.setAttribute('aria-label', words().thingSaid(name, lost, note));
}

function renderThings(list) {
  place(ui.things, list.map((t) => {
    const el = thingEl(t);
    el.dataset.name = t.name; // for the label read aloud, without the phrase breaks
    el.querySelector('.name span').textContent = t.name;
    put(el.querySelector('.keynote'), t.note ?? '');
    put(el.querySelector('.waitnote'), t.wait ?? '');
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
    put(el.querySelector('.note'), a.note ?? '');
    put(el.querySelector('.keynote'), a.keystone ?? '');
    el.classList.toggle('key', !!a.keystone);
    el.setAttribute('aria-expanded', String(state.picked === a.id));
    const w = words();
    el.setAttribute('aria-label', [a.name, a.status && w.said[a.status], a.note, a.keystone].filter(Boolean).join(w.list));
    return el;
  }));
  // the pen draws the new marks along the chain: each tile after what took it down
  const fresh = list.filter((a) => (a.status === 'gone' || a.status === 'later') && tiles.get(a.id).dataset.st !== a.status);
  const plan = pullPlan(fresh);
  for (const a of list) setStatus(tiles.get(a.id), a.status, plan.get(a.id)?.hit ?? 0);
  drawPull(plan);
  return plan;
}

// ---------------------------------------------------------------------------
// The pull: the pen runs from the lost thing to the accounts it takes down, and from each of those to the next,
// faster down the chain. The model says what took each account down (by, roots in web/model.js).
// ---------------------------------------------------------------------------
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
const LINE = 320;     // ms the pen takes to the first tiles; each step down the chain takes 0.72 of the one before
const SHORTEST = 120;
const GAP = 90;       // ms between two tiles the same thing takes down,
const SPREAD = 520;   // and the most all of them take to start
const AFTER_HIT = 200; // ms from a mark starting to the pen leaving that tile: long enough to see what fell first
let justLost = null;  // the thing pressed last, while it is lost

/**
 * When the pen reaches each newly marked tile.
 * @param {{ id: string, by?: string|null, roots?: string[] }[]} fresh
 * @returns {Map<string, { by: string|null, start: number, run: number, hit: number }>}
 */
function pullPlan(fresh) {
  const plan = new Map();
  if (still.matches) {
    fresh.forEach((a, k) => plan.set(a.id, { by: null, start: 0, run: 0, hit: 70 * k }));
    return plan;
  }
  const ids = new Set(fresh.map((a) => a.id));
  const kids = new Map(); // what took them down ('' when nothing on the page) -> the tiles, in the order they stand
  for (const a of fresh) {
    const by = (justLost && a.roots?.includes(justLost) ? justLost : a.by) ?? '';
    kids.set(by, [...(kids.get(by) ?? []), a]);
  }
  const walk = (by, t0, depth) => {
    const list = kids.get(by) ?? [];
    const run = by ? Math.max(SHORTEST, LINE * 0.72 ** depth) : 0;
    const gap = Math.min(GAP, SPREAD / list.length);
    list.forEach((a, k) => {
      const start = t0 + gap * k;
      plan.set(a.id, { by: by || null, start, run, hit: start + run });
      walk(a.id, start + run + AFTER_HIT, depth + 1);
    });
  };
  for (const by of kids.keys()) if (!ids.has(by)) walk(by, 0, 0);
  return plan;
}

/** The box of an element inside the board. */
function boxIn(el, base) {
  const r = el.getBoundingClientRect();
  return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height, cx: r.left - base.left + r.width / 2, cy: r.top - base.top + r.height / 2 };
}

/** Where the line from the middle of a box towards a point leaves the box, pulled `inset` px inside. */
function edgeOf(box, to, inset) {
  const dx = to.x - box.cx;
  const dy = to.y - box.cy;
  const k = Math.min(
    dx ? Math.max(box.w / 2 - inset, 1) / Math.abs(dx) : Infinity,
    dy ? Math.max(box.h / 2 - inset, 1) / Math.abs(dy) : Infinity
  );
  return Number.isFinite(k) ? { x: box.cx + dx * k, y: box.cy + dy * k } : { x: box.cx, y: box.cy };
}

/** A pen line from one box to another: a hop over the row for a tile beside it, else nearly straight. */
function pullPath(from, to, seed) {
  const j = jitter(seed);
  const n = (v) => v.toFixed(1);
  if (Math.abs(to.cy - from.cy) < to.h / 2) {
    const dir = Math.sign(to.cx - from.cx) || 1;
    const a = { x: from.cx + dir * from.w * 0.22, y: from.y - 2 };
    const b = { x: to.cx - dir * to.w * 0.16, y: to.y + 12 };
    const up = Math.min(58, Math.max(26, Math.abs(b.x - a.x) * 0.2)) + j(5);
    return {
      d: `M${n(a.x)} ${n(a.y)} C${n(a.x + (b.x - a.x) * 0.25)} ${n(a.y - up)} ${n(a.x + (b.x - a.x) * 0.78)} ${n(a.y - up * 0.9)} ${n(b.x)} ${n(b.y)}`,
      jx: dir * 0.5,
      jy: 0.85
    };
  }
  const a = edgeOf(from, { x: to.cx, y: to.cy }, 6);
  const b = edgeOf(to, { x: from.cx, y: from.cy }, 14);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const bend = (t) => {
    const off = j(len * 0.06);
    return `${n(a.x + (b.x - a.x) * t - uy * off)} ${n(a.y + (b.y - a.y) * t + ux * off)}`;
  };
  return { d: `M${n(a.x)} ${n(a.y)} C${bend(0.3)} ${bend(0.7)} ${n(b.x)} ${n(b.y)}`, jx: ux, jy: uy };
}

// On a small screen the tiles may be below the edge when a thing is pressed: move the page up, no further than
// the headline, so the pen is seen running.
let framing = false; // a thing was just pressed
function frame() {
  const need = ui.grid.getBoundingClientRect().bottom + 12 - window.innerHeight;
  const by = Math.min(need, ui.head.getBoundingClientRect().top);
  if (by > 4) window.scrollBy({ top: by, behavior: still.matches ? 'auto' : 'smooth' });
}

let vines = null; // the <svg> over the board
let vinesTimer = 0;

function drawPull(plan) {
  const lines = [...plan].filter(([, p]) => p.by);
  if (!lines.length) return;
  const NS = 'http://www.w3.org/2000/svg';
  if (!vines) {
    vines = document.createElementNS(NS, 'svg');
    vines.setAttribute('class', 'vines');
    vines.setAttribute('aria-hidden', 'true');
    ui.board.append(vines);
  }
  const base = ui.board.getBoundingClientRect();
  const g = document.createElementNS(NS, 'g');
  let end = 0;
  for (const [id, p] of lines) {
    const fromEl = thingEls.get(p.by)?.querySelector('.art') ?? tiles.get(p.by)?.querySelector('.sq');
    const tile = tiles.get(id);
    if (!fromEl || !fromEl.isConnected) continue;
    const { d, jx, jy } = pullPath(boxIn(fromEl, base), boxIn(tile.querySelector('.sq'), base), p.by + '>' + id);
    tile.style.setProperty('--jx', jx.toFixed(2));
    tile.style.setProperty('--jy', jy.toFixed(2));
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('pathLength', '1');
    path.style.setProperty('--start', p.start + 'ms');
    path.style.setProperty('--run', p.run + 'ms');
    g.append(path);
    end = Math.max(end, p.hit);
  }
  vines.append(g);
  // the lines stay while the marks are drawn, then fade: the crosses are what is left
  clearTimeout(vinesTimer);
  for (const old of vines.querySelectorAll('g.done')) old.remove();
  vinesTimer = setTimeout(() => {
    for (const each of vines.querySelectorAll('g')) each.classList.add('done');
    vinesTimer = setTimeout(() => vines.replaceChildren(), 700);
  }, end + 900);
}

// The headline counts up as the crosses land ("locked out of one account", "two", ...), then says the rest.
let count = null; // { r, shown, timers } while it counts

function stopCount() {
  if (!count) return;
  count.timers.forEach(clearTimeout);
  count = null;
  ui.head.removeAttribute('aria-busy');
  ui.headline.style.minHeight = '';
}

/** @param {Map<string, { hit: number }>} plan the marks being drawn now */
function writeHead(r, plan) {
  const hits = r.accounts.filter((a) => a.status === 'gone' && plan.has(a.id)).map((a) => plan.get(a.id).hit).sort((x, y) => x - y);
  if (hits.length && r.counting.length && !still.matches) {
    stopCount();
    const before = Math.max(r.counting.length - hits.length, 0); // crossed out already
    count = { r, shown: before, timers: [] };
    ui.head.setAttribute('aria-busy', 'true'); // read aloud once, when the counting is over
    put(ui.sub, '');
    // as tall as it will be at the end, from the start, so nothing under it moves while the pen runs
    const shown = [...ui.headline.childNodes];
    put(ui.headline, r.headline);
    ui.headline.style.minHeight = ui.headline.offsetHeight + 'px';
    ui.headline.replaceChildren(...shown);
    if (before) put(ui.headline, r.counting[before - 1]);
    for (const t of hits) {
      count.timers.push(setTimeout(() => {
        count.shown += 1;
        put(ui.headline, count.r.counting[Math.min(count.shown, count.r.counting.length) - 1] ?? count.r.headline);
      }, t + 90));
    }
    count.timers.push(setTimeout(() => {
      const last = count.r;
      stopCount();
      put(ui.headline, last.headline);
      put(ui.sub, last.sub);
    }, hits.at(-1) + 520));
    return;
  }
  // a newer result for the scene being counted (the full one, or one in the other language): its words from the next number on
  if (count && r.counting.length) {
    count.r = r;
    return;
  }
  stopCount();
  put(ui.headline, r.headline);
  put(ui.sub, r.sub);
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
  el.style.setProperty('--d', (marked ? delay : 0) + 'ms');
  if (marked) {
    void el.offsetWidth; // start the strokes again
    el.classList.add(st);
  }
  timers.set(el, setTimeout(() => {
    el.classList.remove('erasing-gone', 'erasing-later');
    if (marked) el.classList.add('settled');
  }, marked ? delay + 700 : 170));
}

let queryOpen = false; // the query behind the paths is showing; it stays open from tile to tile

function renderReason(r) {
  const refocus = ui.reason.contains(document.activeElement);
  dropGraph();
  ui.reason.textContent = '';
  if (state.picked && r.reason?.rows) {
    const name = r.accounts.find((x) => x.id === state.picked)?.name ?? shortName(state.picked, state.lang);
    renderPaths(r.reason, { id: state.picked, name });
    if (refocus) ui.reason.querySelector('button')?.focus();
    return;
  }
  graphKey = '';
  const a = state.picked && r.reason && r.reason.text ? r.accounts.find((x) => x.id === state.picked) : null;
  if (!a) return;
  const name = document.createElement('b');
  name.textContent = a.name + ': ';
  ui.reason.append(name, fit(r.reason.text));
  if (r.reason.source) {
    const link = document.createElement('a');
    link.href = r.reason.source;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = words().source;
    ui.reason.append(' ', link);
  }
}

/** An element with a class, and its text put in as a sentence when given. */
function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) put(el, text);
  return el;
}

/** Code as it is: no phrase breaks put in. */
function code(text) {
  const el = document.createElement('code');
  el.textContent = text;
  return el;
}

// ---------------------------------------------------------------------------
// The same paths drawn as one graph over the rows: the pressed account on the left, what was lost on the right
// (layoutPaths in web/graph.js). The rows say it all in words, so the drawing is hidden from screen readers.
// ---------------------------------------------------------------------------
const NS = 'http://www.w3.org/2000/svg';
let graphWatch = null; // the ResizeObserver of the graph on screen
let graphTimer = 0;    // ends the drawing of the lines
let graphKey = '';     // the paths last drawn: the same ones coming again (the full result after the quick one) are not drawn again

function dropGraph() {
  graphWatch?.disconnect();
  graphWatch = null;
  clearTimeout(graphTimer);
}

/** The mark a node is drawn as: a logo tile, a drawing of the thing, the clock, or a dot. */
function markerOf(n) {
  const dot = make('span', 'dot');
  if (n.account) {
    const tile = make('span', 'tile');
    tile.innerHTML = logoMarkup(n.id);
    dot.append(tile);
  } else if (n.later) dot.innerHTML = clockMarkup(n.id);
  else if (n.art && ART[n.art]) dot.innerHTML = ART[n.art];
  else dot.classList.add('plain');
  if (n.end) dot.insertAdjacentHTML('beforeend', crossMarkup(n.id));
  return dot;
}

/** Dim what row k does not pass through; k null lights everything. */
function lightRow(graph, k) {
  if (k === null) delete graph.dataset.on;
  else graph.dataset.on = String(k);
  // by class, not by an attribute selector: "1" would also match inside "10"
  for (const el of graph.querySelectorAll('[data-rows]')) {
    el.classList.toggle('dim', k !== null && !el.dataset.rows.split(' ').includes(String(k)));
  }
}

/** The graph element for these rows; placed (and its lines drawn) by the function it returns once it is in the page. */
function makeGraph(reason, root) {
  const w = words();
  const ends = { lost: w.lostEnd, missing: w.missingEnd, closed: w.closedEnd };
  const g = layoutPaths(root, reason.rows);
  const graph = make('div', 'graph');
  graph.setAttribute('aria-hidden', 'true');
  const wires = document.createElementNS(NS, 'svg');
  wires.setAttribute('class', 'wires');
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const paths = g.links.map((l) => {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('class', 'wire');
    path.setAttribute('pathLength', '1');
    path.dataset.rows = l.rows.join(' ');
    wires.append(path);
    return { path, from: byId.get(l.from), to: byId.get(l.to) };
  });
  graph.append(wires);
  const els = g.nodes.map((n) => {
    // g-: the page's own .item and .way rules (the things you hold, the rows) must not reach the graph
    const cls = ['gnode', 'g-' + n.kind];
    if (n.account && n.kind !== 'root') cls.push('account');
    if (n.end) cls.push('end', n.end);
    if (n.later) cls.push('later');
    if (n.art && ART[n.art] && !n.account && !n.later) cls.push('pic');
    if (n.col === 0) cls.push('first');
    else if (n.col === g.cols) cls.push('last');
    const el = make('span', cls.join(' '));
    el.dataset.rows = n.rows.join(' ');
    el.append(markerOf(n));
    // a way's own words are in the rows; only the clock says what to wait for
    if (n.later) {
      if (n.wait) el.append(make('span', 'glabel wait hand', w.waitNote(n.wait)));
    } else if (n.kind !== 'way') {
      // the cross already says a lost thing is lost; the other ends say why they stop
      el.append(make('span', 'glabel', n.end && n.end !== 'lost' ? w.ended(n.name, ends[n.end]) : n.name));
    }
    graph.append(el);
    return { el, n };
  });

  let placedW = 0;
  const place = (draw) => {
    const W = graph.clientWidth;
    if (!W || !graph.isConnected) return;
    placedW = W;
    const narrow = W < 520;
    const padL = narrow ? 30 : 40;
    const padR = narrow ? 46 : 48; // half a laptop and its cross
    const padT = 68; // two lines of label over a drawing in the top lane
    const padB = 44;
    const laneH = 78;
    const span = W - padL - padR;
    const x = (col) => padL + (col / g.cols) * span;
    const y = (lane) => padT + lane * laneH;
    const height = padT + (g.lanes - 1) * laneH + padB;
    graph.style.height = height + 'px';
    // items stand two columns apart, so a label may take nearly that much
    graph.style.setProperty('--lw', Math.max(60, (2 * span) / g.cols - 12) + 'px');
    for (const { el, n } of els) {
      el.style.left = x(n.col).toFixed(1) + 'px';
      el.style.top = y(n.lane).toFixed(1) + 'px';
    }
    const f = (v) => v.toFixed(1);
    for (const { path, from, to } of paths) {
      const x1 = x(from.col);
      const y1 = y(from.lane);
      const x2 = x(to.col);
      const y2 = y(to.lane);
      const mx = (x1 + x2) / 2;
      path.setAttribute('d', `M${f(x1)} ${f(y1)} C${f(mx)} ${f(y1)} ${f(mx)} ${f(y2)} ${f(x2)} ${f(y2)}`);
    }
    // a note under the lowest mark (what to wait for) may run past the bottom: make room for it
    const top = graph.getBoundingClientRect().top;
    const low = Math.max(...els.map(({ el }) => (el.lastElementChild ?? el).getBoundingClientRect().bottom - top));
    if (low + 14 > height) graph.style.height = Math.ceil(low + 14) + 'px';
    if (!draw || still.matches) return;
    // left to right, a column at a time, all of it within 600ms
    const step = Math.floor(600 / g.cols);
    for (const { path, from } of paths) {
      path.style.setProperty('--delay', from.col * step + 'ms');
      path.style.setProperty('--run', step + 'ms');
    }
    graph.classList.add('draw');
    // the drawing holds the lines' opacity while it runs: let go of it after, so dimming works
    graphTimer = setTimeout(() => graph.classList.remove('draw'), 600 + 80);
  };

  return {
    graph,
    start() {
      const key = root.id + '>' + reason.rows.map((row) => row.chain.map((t) => t.id).join(',')).join('|');
      place(key !== graphKey);
      graphKey = key;
      graphWatch = new ResizeObserver(() => {
        if (graph.clientWidth !== placedW) place(false);
      });
      graphWatch.observe(graph);
    }
  };
}

/**
 * The paths through the graph that stop the pressed account (reasonFor in web/model.js): a sentence, the
 * paths drawn as a graph, one row per way in, each arrow meaning "needs", and the Cypher statement that found
 * them, shown on request.
 * @param {{ id: string, name: string }} root the pressed account
 */
function renderPaths(reason, root) {
  const w = words();
  const list = make('ul', 'paths');
  const ends = { lost: w.lostEnd, missing: w.missingEnd, closed: w.closedEnd };
  const drawn = makeGraph(reason, root);
  let pinned = null; // the row pressed (on a touch screen, the only way to light one)
  reason.rows.forEach((row, k) => {
    const li = make('li', 'path');
    li.dataset.row = String(k);
    li.addEventListener('mouseenter', () => lightRow(drawn.graph, k));
    li.addEventListener('mouseleave', () => lightRow(drawn.graph, pinned));
    li.addEventListener('click', () => {
      pinned = pinned === k ? null : k;
      for (const el of list.children) el.classList.toggle('pinned', el.dataset.row === String(pinned));
      lightRow(drawn.graph, pinned);
    });
    // a slow way that says its wait is drawn as the clock and the wait, not as its long label
    const waited = row.state === 'later' && row.wait && row.chain.length > 1;
    (waited ? row.chain.slice(0, -1) : row.chain).forEach((t, k) => {
      const step = make('span', 'step');
      if (k) {
        const to = make('span', 'to', w.arrow);
        to.setAttribute('aria-hidden', 'true');
        step.append(to);
      }
      if (t.kind === 'way') step.append(make('span', 'tok way', t.name));
      else {
        const tok = make('span', 'tok need' + (t.account ? ' account' : '') + (t.end ? ' ' + t.end : ''));
        if (t.account) {
          const mini = make('span', 'mini');
          mini.innerHTML = logoMarkup(t.id);
          mini.setAttribute('aria-hidden', 'true');
          tok.append(mini);
        }
        tok.append(make('span', '', t.end ? w.ended(t.name, ends[t.end]) : t.name));
        step.append(tok);
      }
      li.append(step);
    });
    if (row.state === 'later') {
      // the slow way it opens through: the red clock, and what to wait for
      const waits = make('span', 'step waits');
      waits.innerHTML = clockMarkup(row.way);
      if (waited) {
        const to = make('span', 'to', w.arrow);
        to.setAttribute('aria-hidden', 'true');
        waits.prepend(to);
      }
      if (row.wait) waits.append(make('span', 'hand', w.waitNote(row.wait)));
      li.append(waits);
    }
    list.append(li);
  });

  const button = make('button', 'link');
  button.type = 'button';
  button.setAttribute('aria-controls', 'reason-query');
  const query = make('div', 'query');
  query.id = 'reason-query';
  query.setAttribute('aria-live', 'off'); // read when opened, not each time a tile is pressed
  const statement = make('pre', 'cypher');
  statement.append(code(reason.query.statement));
  // one parameter a line; a list wraps after its commas
  const shown = (v) => (Array.isArray(v) ? '[' + v.map((x) => JSON.stringify(x)).join(', ') + ']' : JSON.stringify(v));
  const params = make('pre', 'params');
  params.append(code('{\n' + Object.entries(reason.query.parameters).map(([k, v]) => '  ' + JSON.stringify(k) + ': ' + shown(v)).join(',\n') + '\n}'));
  query.append(statement, params, make('p', '', w.queryNote));
  const paint = () => {
    button.setAttribute('aria-expanded', String(queryOpen));
    put(button, queryOpen ? w.hideQuery : w.showQuery);
    query.hidden = !queryOpen;
  };
  button.addEventListener('click', () => {
    queryOpen = !queryOpen;
    paint();
  });
  paint();

  ui.reason.append(make('p', 'said', reason.said), drawn.graph, list, make('p', 'arrows', w.arrows), button, query);
  drawn.start();
}

// ---------------------------------------------------------------------------
// The "if" rows: what, if it is true, gets accounts back. Pressing one says it is true (again: takes it back).
// ---------------------------------------------------------------------------
const MOST_LOGOS = 6; // more than this: the first five and "+N"

/**
 * Whether the row with this id ('answer:<question>:<answer>' or 'have:<id>') is pressed, from the state
 * (rows drawn before the last press may be out of date).
 */
function isPressed(id) {
  const [kind, q, a] = id.split(':');
  return kind === 'answer' ? state.answers[q] === a : state.have.includes(id.slice('have:'.length));
}

function pressRow(row) {
  const pressed = !isPressed(row.id);
  if (row.kind === 'answer') {
    const [, q, a] = row.id.split(':');
    const answers = { ...state.answers };
    if (pressed) answers[q] = a;
    else delete answers[q];
    state.answers = cleanAnswers(state.services, answers);
  } else {
    const id = row.id.slice('have:'.length);
    state.have = cleanHave(state.services, pressed ? [...state.have, id] : state.have.filter((x) => x !== id));
  }
  // the rows on screen show it at once (another answer to the same question lets go); new rows come with the full result
  for (const b of ui.next.querySelectorAll('button.if')) b.setAttribute('aria-pressed', String(isPressed(b.dataset.id)));
  save();
  compute();
}

function rowEl(row) {
  const w = words();
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'if';
  b.dataset.id = row.id;
  b.setAttribute('aria-pressed', String(row.pressed));
  const sentence = (row.kind === 'answer' ? w.ifAnswer : w.ifHave)(row.text);
  const text = document.createElement('span');
  text.className = 'cond';
  put(text, sentence);
  const saves = document.createElement('span');
  saves.className = 'saves';
  const list = row.rescues.length > MOST_LOGOS ? row.rescues.slice(0, MOST_LOGOS - 1) : row.rescues;
  for (const a of list) {
    const tile = document.createElement('span');
    tile.className = a.status === 'closer' ? 'mini closer' : 'mini';
    tile.innerHTML = logoMarkup(a.id) + (a.status === 'later' ? clockMarkup(a.id) : '');
    saves.append(tile);
  }
  if (list.length < row.rescues.length) {
    const more = document.createElement('span');
    more.className = 'mini count';
    more.textContent = '+' + (row.rescues.length - list.length);
    saves.append(more);
  }
  // read aloud: the sentence, then each account it gets back and how
  b.setAttribute('aria-label', [sentence, ...row.rescues.map((a) => a.name + ': ' + w.said[a.status])].join(w.list));
  b.append(text, saves);
  b.addEventListener('click', () => pressRow(row));
  return b;
}

function renderIfs(rows, more) {
  const focused = ui.next.contains(document.activeElement) ? document.activeElement.dataset.id ?? 'more' : null;
  ui.next.textContent = '';
  if (!rows.length) return;
  const title = document.createElement('p');
  title.className = 'ifs-title';
  put(title, words().ifsTitle);
  ui.next.append(title);
  for (const row of rows) ui.next.append(rowEl(row));
  if (more) {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'link more';
    put(link, words().showMore);
    link.addEventListener('click', () => {
      allRows = true;
      link.disabled = true; // the rest are being worked out; the new rows replace this list
      compute({ busy: false });
    });
    ui.next.append(link);
  }
  if (focused) {
    const again = [...ui.next.querySelectorAll('button')].find((b) => (b.dataset.id ?? 'more') === focused);
    (again ?? ui.next.querySelector('button'))?.focus();
  }
}

// ---------------------------------------------------------------------------
// What the person does
// ---------------------------------------------------------------------------
function toggleLost(id) {
  if (state.lost.has(id)) state.lost.delete(id);
  else state.lost.add(id);
  justLost = state.lost.has(id) ? id : null;
  framing = state.lost.has(id);
  const el = thingEls.get(id);
  paintLost(el, el.dataset.name, state.lost.has(id), '');
  compute();
}

ui.lang.addEventListener('click', () => {
  state.lang = words().switchLang;
  saveLang();
  if (params.has('lang')) {
    params.set('lang', state.lang);
    history.replaceState(null, '', '?' + params);
  }
  if (state.lang === 'ja') loadPhrases();
  paintWords();
  // the rows come with the full result: until it is here, none are better than rows in the other language
  if (!seen.has(sceneKey(inputNow()) + '|' + (state.picked ?? ''))) ui.next.textContent = '';
  compute();
});

function pick(id) {
  state.picked = state.picked === id ? null : id;
  for (const [tid, el] of tiles) el.setAttribute('aria-expanded', String(tid === state.picked));
  if (!state.picked) {
    dropGraph();
    ui.reason.textContent = '';
  }
  else compute({ busy: false });
}

ui.changeAnswers.addEventListener('click', () => {
  state.answers = {};
  state.have = [];
  save();
  compute();
});

// The graph with the answers written in, as a JSON file for an AI agent (src/core/portable.js).
const saveAgentWords = [...ui.saveAgent.childNodes]; // both languages, from web/index.html
ui.saveAgent.addEventListener('click', async () => {
  if (saving || dbFailed) return;
  saving = true;
  ui.saveAgent.disabled = true;
  let said;
  try {
    await dbReady;
    const data = await fullRemote().export({ services: state.services, answers: state.answers, have: state.have });
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lossproof.json';
    document.body.append(a);
    a.click();
    a.remove();
    // revoked on the next turn, after the click has started the download
    setTimeout(() => URL.revokeObjectURL(url), 0);
    said = words().saved;
  } catch (err) {
    console.error('[lossproof] could not save the file for an AI agent', err);
    said = words().saveFailed;
  }
  ui.saveAgent.textContent = said;
  setTimeout(() => {
    ui.saveAgent.replaceChildren(...saveAgentWords);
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
  state.have = cleanHave(next, state.have);
  state.picked = null;
  dropGraph();
  ui.reason.textContent = '';
  save();
  compute();
}
ui.done.addEventListener('click', closePicker);
ui.picker.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePicker();
});

// The tiles are known before the database is ready; the rest comes with the first result.
if (state.lang === 'ja') loadPhrases();
paintWords();
renderTiles(state.services.map((id) => ({ id, name: shortName(id, state.lang) })));
compute();
