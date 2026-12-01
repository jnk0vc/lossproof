import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { GLASS, GlassScene, hasWebGL2 } from './glass.js';
import {
  PICKABLE, DEFAULT_SERVICES, LOSABLE, LOOK, MAX_PANES, PANE_SHOWS,
  cleanServices, cleanAnswers, cleanSkipped
} from './model.js';

const STORE_KEY = 'lossproof.web.v1';

// ---------------------------------------------------------------------------
// Layout tuning (CSS px; 1 world unit = 1 CSS px on the plane z = 0)
// ---------------------------------------------------------------------------
const LAYOUT = {
  CAMERA_DISTANCE: 1700,   // long lens: the depth reads, the panes do not distort
  TURN_DEG: 14,            // result panes turned to the right
  DEPTH_STEP: 170,         // distance between result panes
  GONE_PUSH: 110,          // extra distance for a pane with no way in
  PANE_W_RATIO: 0.76,
  PANE_W_RATIO_NARROW: 0.84, // when the stage is under 560px wide
  PANE_MIN_W: 300,
  PANE_MAX_W: 560,
  MIN_H: [240, 230, 220, 210],
  PAD_TOP: 36,             // text starts below the clear groove along the top
  PAD_BOTTOM: 36,
  STEP_X_RATIO: 0.06,      // each pane further back sits this much (of stage width) to the left
  STEP_X_MAX: 56,
  GAP: 22,                 // between the text of a pane and the top of the pane in front of it
  MARGIN: 40,
  MOVE_MS: 700,

  PICK_TURN_DEG: 6,        // pick pane: turned only a little
  PICK_W_RATIO: 0.92,
  PICK_MAX_W: 780,
  PICK_TWO_COLUMNS_BELOW: 620, // narrower than this, the names go in 2 columns
  PICK_MIN_H: 300,
  STAR_X: 20,              // star centre, from the left of each name button

  SWAP_DEPTH: 900,         // switching screens: panes leave to / come from this far back

  CLOSEUP_TURN_DEG: 5,     // ?closeup=1: the front pane alone, nearly face-on
  CLOSEUP_FILL: 0.8        // share of the window it fills
};

const PICK = MAX_PANES;     // index of the pick pane (after the result panes)
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// ---------------------------------------------------------------------------
// State: saved choices (localStorage), then what the URL asks for
//   ?view=pick | result, &lost=phone,computer, &answers=google.step:app,inbox:gmail,
//   &services=google,apple,..., ?closeup=1[&gone=1]
// ---------------------------------------------------------------------------
const state = {
  view: 'pick',
  services: new Set(DEFAULT_SERVICES),
  lost: new Set(),          // not saved; without lost= in the URL the phone starts out lost
  answers: {},
  skipped: [],
  trying: null,             // the "one thing to add" being tried; not saved
  picked: null,             // no reason line until an account is pressed
  expanded: new Set(),      // panes showing every name
  removedFor: null          // the keystone is shown taken away in this scene (sceneKey); not saved
};

function loadSaved() {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return;
    if (Array.isArray(saved.services)) {
      const services = cleanServices(saved.services.filter((x) => typeof x === 'string'));
      if (services.length) state.services = new Set(services);
    }
    const services = [...state.services];
    if (saved.answers && typeof saved.answers === 'object') state.answers = cleanAnswers(services, saved.answers);
    if (Array.isArray(saved.skipped)) state.skipped = cleanSkipped(services, saved.skipped);
  } catch {
    // unreadable or broken: keep the defaults
  }
}

const params = new URLSearchParams(location.search);
const fromUrl = ['view', 'lost', 'answers', 'services', 'closeup'].some((k) => params.has(k));
loadSaved();
const closeup = params.get('closeup') === '1';
if (params.has('services')) {
  const services = cleanServices(params.get('services').split(','));
  if (services.length) state.services = new Set(services);
}
if (params.get('view') === 'result') state.view = 'result';
for (const thing of (params.get('lost') || '').split(',')) {
  if (LOSABLE.includes(thing)) state.lost.add(thing);
}
// nothing lost is asked for with an empty lost=; ?closeup=1 keeps its own rule below
if (!params.has('lost') && !closeup) state.lost.add('phone');
if (params.has('answers')) {
  const raw = {};
  for (const pair of params.get('answers').split(',')) {
    const [id, value] = pair.split(':');
    if (id && value) raw[id] = value;
  }
  state.answers = cleanAnswers([...state.services], raw);
  state.skipped = [];
}
if (closeup) {
  document.documentElement.classList.add('closeup');
  state.view = 'result';
  if (params.get('gone') === '1') LOSABLE.forEach((x) => state.lost.add(x));
}

function save() {
  if (fromUrl) return; // a link for checking: do not overwrite what the person chose
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({
      services: [...state.services], answers: state.answers, skipped: state.skipped
    }));
  } catch {
    // storage blocked: nothing to do
  }
}

const $ = (id) => document.getElementById(id);
const ui = {
  wordsPick: $('words-pick'),
  wordsResult: $('words-result'),
  go: $('go'),
  chosenNote: $('chosen-note'),
  dbError: $('db-error'),
  changeAccounts: $('change-accounts'),
  changeAnswers: $('change-answers'),
  saveAgent: $('save-agent'),
  said: $('said'),
  headline: $('headline'),
  counts: $('counts'),
  phone: $('thing-phone'),
  computer: $('thing-computer'),
  keyRow: $('key-row'),
  key: $('key'),
  keyNote: $('key-note'),
  question: $('question'),
  qText: $('q-text'),
  qOptions: $('q-options'),
  qNote: $('q-note'),
  stage: $('stage'),
  canvas: $('glass-canvas'),
  flat: $('flat-stage')
};

// ---------------------------------------------------------------------------
// The database: in a worker (web/worker.js), loaded in the background; the pick screen does not need it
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
    sync: (services) => call('sync', { services }),
    result: (input) => call('result', { input }),
    export: (input) => call('export', { input })
  };
}

let remote = null;
let dbFailed = false;
let saving = false; // the file for an AI agent is being made, or its message is showing
let dbStarted = false;
let waitingForDb = false;

// The worker failed to start or to work something out: back to the pick screen with the message.
function failDb(err) {
  console.error('[lossproof] the database did not work', err);
  if (dbFailed) return;
  dbFailed = true;
  ui.said.classList.remove('busy');
  if (state.view === 'result') state.view = 'pick';
  update();
}

const dbReady = (async () => {
  remote = startRemote();
  await remote.open();
})();
dbReady.then(
  () => {
    dbStarted = true;
    update();
  },
  failDb
);

// ---------------------------------------------------------------------------
// Pane DOM (the text and buttons stay real DOM)
// ---------------------------------------------------------------------------
function paneShell(className) {
  const el = document.createElement('div');
  el.className = 'pane ' + className;
  const inner = document.createElement('div');
  inner.className = 'pane-in';
  el.append(inner);
  return { el, inner };
}

// One button per account, kept across updates so focus stays on it.
const accountButtons = new Map();
function accountButton(id) {
  let a = accountButtons.get(id);
  if (a) return a;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'acct';
  const name = document.createElement('span');
  name.className = 'acct-name';
  const line = document.createElement('span');
  line.className = 'acct-state';
  const dot = document.createElement('span');
  dot.className = 'dot';
  const word = document.createElement('span');
  line.append(dot, word);
  btn.append(name, line);
  btn.addEventListener('click', () => {
    state.picked = id;
    update();
  });
  a = { id, btn, name, line, dot, word };
  accountButtons.set(id, a);
  return a;
}

// The keystone: one name, large. Pressing it shows the scene with it taken away (the result is not worked out again).
const keystoneBtn = document.createElement('button');
keystoneBtn.type = 'button';
keystoneBtn.className = 'keystone';
keystoneBtn.setAttribute('aria-pressed', 'false');
keystoneBtn.addEventListener('click', () => {
  state.removedFor = state.removedFor === sceneKey() ? null : sceneKey();
  applyResult();
});

function buildResultPane(k) {
  const { el, inner } = paneShell(k === 0 ? 'pane-near' : '');
  const names = document.createElement('div');
  names.className = 'names';
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'more';
  more.addEventListener('click', () => {
    if (state.expanded.has(k)) state.expanded.delete(k);
    else state.expanded.add(k);
    applyResult();
  });
  const reason = document.createElement('p');
  reason.className = 'reason';
  const reasonText = document.createElement('span');
  const source = document.createElement('a');
  source.className = 'source';
  source.textContent = 'Source';
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  reason.append(reasonText, source);
  inner.append(names, reason);
  return { k, el, inner, names, more, reason, reasonText, source, present: false, gonePush: false, fade: 0, fadeTarget: 0, h: 0, contentBottom: 0, mask: '' };
}

function buildPickPane() {
  const { el, inner } = paneShell('pane-pick');
  const grid = document.createElement('div');
  grid.className = 'pick-grid';
  inner.append(grid);
  const services = PICKABLE.map(({ id, name }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'svc';
    btn.textContent = name;
    btn.addEventListener('click', () => {
      if (state.services.has(id)) state.services.delete(id);
      else state.services.add(id);
      state.trying = null;
      state.answers = cleanAnswers([...state.services], state.answers);
      state.skipped = cleanSkipped([...state.services], state.skipped);
      save();
      update();
    });
    grid.append(btn);
    return { id, name, btn, amount: state.services.has(id) ? 1 : 0, target: 0, x: 0, y: 0 };
  });
  return { k: PICK, el, inner, grid, services, present: false, fade: 0, fadeTarget: 0, h: 0, mask: '' };
}

const panes = Array.from({ length: MAX_PANES }, (_, k) => buildResultPane(k));
const pick = buildPickPane();
const all = panes.concat([pick]);

// ---------------------------------------------------------------------------
// State to DOM
// ---------------------------------------------------------------------------
function setThing(btn, on) {
  btn.classList.toggle('off', !on);
  btn.setAttribute('aria-pressed', String(on));
}

let shownQuestion = '';
function showQuestion(q) {
  const key = q ? q.id + '|' + q.note : '';
  ui.question.hidden = !q;
  ui.keyRow.hidden = !!q;
  if (key === shownQuestion) return;
  const hadFocus = ui.question.contains(document.activeElement);
  shownQuestion = key;
  ui.qOptions.textContent = '';
  if (!q) {
    if (hadFocus && !ui.key.hidden) ui.key.focus();
    return;
  }
  ui.qText.textContent = q.text;
  ui.qNote.textContent = q.note;
  for (const [value, label] of q.options) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill thing answer';
    b.textContent = label;
    b.addEventListener('click', () => {
      state.answers = Object.assign({}, state.answers, { [q.id]: value });
      save();
      update();
    });
    ui.qOptions.append(b);
  }
  const unsure = document.createElement('button');
  unsure.type = 'button';
  unsure.className = 'pill thing answer unsure';
  unsure.textContent = "I don't know";
  unsure.addEventListener('click', () => {
    if (!state.skipped.includes(q.id)) state.skipped = state.skipped.concat([q.id]);
    save();
    update();
  });
  ui.qOptions.append(unsure);
  if (hadFocus) ui.qOptions.firstChild.focus();
}

// What the keystone toggle belongs to: the scene, not the account that is pressed.
function sceneKey() {
  return JSON.stringify([[...state.services], [...state.lost], state.answers, state.skipped, state.trying && state.trying.id]);
}

// The last result from the model, and the one being worked out.
let current = null;
let computeToken = 0;

function inputOf() {
  return {
    services: [...state.services],
    lost: [...state.lost],
    answers: state.answers,
    skipped: state.skipped,
    trying: state.trying,
    picked: state.picked
  };
}

// The worker works it out; the last result stays on screen until the new one arrives.
async function compute() {
  const token = ++computeToken;
  ui.said.classList.add('busy');
  try {
    await dbReady;
  } catch {
    return; // the failure handler shows the message
  }
  if (token !== computeToken || state.view !== 'result') return;
  let r;
  try {
    r = await remote.result(inputOf());
  } catch (err) {
    if (token === computeToken) failDb(err);
    return;
  }
  if (token !== computeToken) return;
  current = r;
  ui.said.classList.remove('busy');
  applyResult();
}

// Result to DOM: words, next step and panes.
function applyResult() {
  const r = current;
  const onResult = state.view === 'result';
  if (r) {
    ui.headline.textContent = r.headline;
    ui.counts.textContent = r.counts;

    if (r.question) {
      showQuestion(r.question);
    } else {
      showQuestion(null);
      const a = r.add;
      ui.key.hidden = !(a && a.candidate);
      if (a && a.candidate) {
        ui.key.textContent = a.label;
        ui.key.classList.toggle('taken', a.trying);
      }
      ui.keyNote.textContent = a ? a.note : '';
    }
  }

  const removed = !!(r && r.keystone) && state.removedFor === sceneKey();
  panes.forEach((p, k) => {
    const pv = r && onResult ? r.panes[k] : null;
    p.present = !!pv;
    if (!pv) return;
    if (pv.kind === 'keystone') {
      const hadFocus = document.activeElement === keystoneBtn;
      keystoneBtn.textContent = pv.names[0].name;
      keystoneBtn.setAttribute('aria-pressed', String(removed));
      if (keystoneBtn.parentNode !== p.names || p.names.childNodes.length !== 1) p.names.replaceChildren(keystoneBtn);
      if (hadFocus && document.activeElement !== keystoneBtn) keystoneBtn.focus();
      p.reason.hidden = true;
      p.gonePush = false;
      p.fadeTarget = 0;
      p.el.classList.remove('gone');
      return;
    }
    // with the keystone taken away, the accounts that hang on it have no way in
    const away = removed && pv.kind === 'hang';
    const fade = away ? 1 : pv.fade;
    const open = state.expanded.has(k);
    const cut = pv.names.length > PANE_SHOWS && !open;
    const list = cut ? pv.names.slice(0, PANE_SHOWS) : pv.names;
    const focused = document.activeElement;
    const buttons = list.map((n) => {
      const a = accountButton(n.id);
      const look = LOOK[away ? 'gone' : n.status];
      a.name.textContent = n.name;
      a.name.style.color = look.fg;
      a.name.style.textDecoration = look.td;
      a.line.style.color = look.sc;
      a.dot.style.borderColor = look.sc;
      a.dot.style.background = look.dot;
      a.word.textContent = look.word;
      a.btn.setAttribute('aria-current', state.picked === n.id ? 'true' : 'false');
      return a.btn;
    });
    if (pv.names.length > PANE_SHOWS) {
      p.more.textContent = open ? 'Show fewer' : 'and ' + (pv.names.length - PANE_SHOWS) + ' more';
      p.more.setAttribute('aria-expanded', String(open));
      buttons.push(p.more);
    }
    p.names.replaceChildren(...buttons);
    if (focused && buttons.includes(focused) && document.activeElement !== focused) focused.focus();

    const showReason = r.reason && state.picked && pv.ids.includes(state.picked) && r.reason.text;
    p.reason.hidden = !showReason;
    if (showReason) {
      p.reasonText.textContent = r.reason.text + (r.reason.source ? ' ' : '');
      p.source.hidden = !r.reason.source;
      if (r.reason.source) p.source.href = r.reason.source;
    }
    p.gonePush = fade === 1;
    p.fadeTarget = fade;
    p.el.classList.toggle('gone', fade === 1);
  });

  if (mode === 'gl') {
    layout();
    if (document.hidden) renderNow(); // no animation frames while hidden: draw once now
  } else if (mode === 'flat') layoutFlat();
}

function update() {
  const onPick = state.view === 'pick';
  ui.wordsPick.hidden = !onPick;
  ui.wordsResult.hidden = onPick;

  // screen 1
  const n = state.services.size;
  ui.go.disabled = n === 0 || dbFailed;
  ui.chosenNote.textContent = waitingForDb ? 'Getting ready…' : n ? n + ' chosen' : 'Choose at least one.';
  ui.dbError.hidden = !dbFailed;
  for (const s of pick.services) {
    const on = state.services.has(s.id);
    s.btn.setAttribute('aria-pressed', String(on));
    s.target = on ? 1 : 0;
  }
  pick.present = onPick;

  // screen 2: what does not need the model
  if (state.removedFor && state.removedFor !== sceneKey()) state.removedFor = null;
  ui.changeAnswers.hidden = Object.keys(state.answers).length === 0;
  ui.saveAgent.disabled = saving || dbFailed;
  setThing(ui.phone, !state.lost.has('phone'));
  setThing(ui.computer, !state.lost.has('computer'));
  if (onPick) {
    ui.question.hidden = true;
    ui.keyRow.hidden = false;
  } else {
    compute();
  }
  applyResult();
}

function toggleLost(thing) {
  if (state.lost.has(thing)) state.lost.delete(thing);
  else state.lost.add(thing);
  update();
}
ui.phone.addEventListener('click', () => toggleLost('phone'));
ui.computer.addEventListener('click', () => toggleLost('computer'));
ui.key.addEventListener('click', () => {
  const a = current && current.add;
  if (!a || !a.candidate) return;
  state.trying = a.trying ? null : a.candidate;
  update();
});
ui.go.addEventListener('click', async () => {
  if (!state.services.size || dbFailed) return;
  if (!dbStarted) {
    waitingForDb = true;
    update();
    try {
      await dbReady;
    } catch {
      return; // the failure handler shows the message
    } finally {
      waitingForDb = false;
    }
  }
  // the result request that follows syncs too; starting now overlaps it with the screen change
  remote.sync(cleanServices([...state.services])).catch(failDb);
  state.view = 'result';
  state.skipped = [];
  state.trying = null;
  state.expanded.clear();
  save();
  update();
});
ui.changeAccounts.addEventListener('click', () => { state.view = 'pick'; update(); });

// The graph with the answers written in, as a JSON file for an AI agent (src/core/portable.js).
const SAVE_LABEL = ui.saveAgent.textContent;
ui.saveAgent.addEventListener('click', async () => {
  if (saving || dbFailed) return;
  saving = true;
  ui.saveAgent.disabled = true;
  let said;
  try {
    await dbReady;
    const { services, answers, skipped } = inputOf();
    const data = await remote.export({ services, answers, skipped });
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
ui.changeAnswers.addEventListener('click', () => {
  state.answers = {};
  state.skipped = [];
  state.trying = null;
  save();
  update();
});

// ---------------------------------------------------------------------------
// WebGL + CSS3D
// ---------------------------------------------------------------------------
let mode = 'none';
let glass = null;
let css = null;
let camera = null;
const cssScene = new THREE.Scene();
const objects = [];
let stageW = 1;
let stageH = 1;
let paneW = 480;
let dirty = true;
let raf = 0;

const deg = (d) => -THREE.MathUtils.degToRad(d); // negative: the right edge comes toward you
const turnOf = (k) => (k === PICK ? deg(LAYOUT.PICK_TURN_DEG) : deg(closeup ? LAYOUT.CLOSEUP_TURN_DEG : LAYOUT.TURN_DEG));

// position and opacity of every pane, eased over MOVE_MS
const anim = all.map(() => ({
  from: new THREE.Vector3(), to: new THREE.Vector3(), cur: new THREE.Vector3(),
  opFrom: 0, opTo: 0, op: 0, t0: -1, placed: false
}));

function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      const d = dx(t);
      if (Math.abs(e) < 1e-5 || Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    return sy(Math.min(1, Math.max(0, t)));
  };
}
const ease = bezier(0.2, 0.7, 0.2, 1);

const instantMoves = () => reducedMotion.matches || document.hidden;

// Send pane k to a place. A pane that was not there comes in from far back;
// a pane that is no longer wanted (target null) goes far back and fades out.
function placeAt(k, target) {
  const a = anim[k];
  const now = performance.now();
  if (target && ![target.x, target.y, target.z].every(Number.isFinite)) return;
  if (!target) {
    if (a.placed && a.opTo === 0) return;     // already leaving or gone
    if (!a.placed || instantMoves()) {
      a.op = a.opFrom = a.opTo = 0;
      a.t0 = -1;
      a.placed = true;                        // so it comes in from far back later
      return;
    }
    a.from.copy(a.cur);
    a.to.copy(a.cur).add(new THREE.Vector3(0, 0, -LAYOUT.SWAP_DEPTH));
    a.opFrom = a.op;
    a.opTo = 0;
    a.t0 = now;
    return;
  }
  if (!a.placed || instantMoves()) {
    a.cur.copy(target);
    a.from.copy(target);
    a.to.copy(target);
    a.op = a.opFrom = a.opTo = 1;
    a.t0 = -1;
    a.placed = true;
    return;
  }
  if (a.op < 0.01 && a.opTo === 0) {          // coming in from far back
    a.cur.copy(target).add(new THREE.Vector3(0, 0, -LAYOUT.SWAP_DEPTH));
  }
  if (a.to.equals(target) && a.opTo === 1) return;
  a.from.copy(a.cur);
  a.to.copy(target);
  a.opFrom = a.op;
  a.opTo = 1;
  a.t0 = now;
}

function startGL() {
  glass = new GlassScene(ui.canvas, all.length, () => enterFlat());
  css = new CSS3DRenderer();
  css.domElement.className = 'css3d';
  ui.stage.append(css.domElement);
  camera = new THREE.PerspectiveCamera(30, 1, 1, 20000);
  all.forEach((p) => {
    const obj = new CSS3DObject(p.el);
    cssScene.add(obj);
    objects.push(obj);
  });
  mode = 'gl';
  const ro = new ResizeObserver(() => { if (mode === 'gl') resize(); });
  ro.observe(ui.stage);
  const pro = new ResizeObserver(() => { if (mode === 'gl') layout(); });
  all.forEach((p) => pro.observe(p.inner));
  resize();
}

function resize() {
  const r = ui.stage.getBoundingClientRect();
  stageW = Math.max(1, Math.round(r.width));
  stageH = Math.max(1, Math.round(r.height));
  const d = LAYOUT.CAMERA_DISTANCE;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(stageH / 2 / d));
  camera.aspect = stageW / stageH;
  camera.position.set(0, 0, d);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  glass.setSize(stageW, stageH, window.devicePixelRatio);
  css.setSize(stageW, stageH);
  // every element in the DOM and shown, so it can be measured
  objects.forEach((o) => { o.visible = true; });
  css.render(cssScene, camera);
  layout();
}

function sizeResultPanes(width) {
  paneW = width;
  const band = Math.round(paneW * GLASS.BAND_RATIO);
  const narrow = paneW < 400;
  for (const p of panes) {
    p.el.style.display = '';                     // hidden panes are measured too; the next render hides them again
    p.el.style.width = paneW + 'px';
    p.inner.style.minHeight = LAYOUT.MIN_H[p.k] + 'px';
    p.inner.style.paddingTop = LAYOUT.PAD_TOP + 'px';
    p.inner.style.paddingBottom = LAYOUT.PAD_BOTTOM + 'px';
    p.inner.style.paddingLeft = (band + (narrow ? 22 : 32)) + 'px';
    p.inner.style.paddingRight = (narrow ? 20 : 32) + 'px';
  }
  for (const p of panes) {
    const h = p.el.offsetHeight;                 // falls back to the minimum when not measurable
    p.h = h > 0 ? h : LAYOUT.MIN_H[p.k];
    const last = p.reason.hidden ? p.names : p.reason;
    const cb = last.offsetTop + last.offsetHeight;
    p.contentBottom = cb > 0 ? cb : LAYOUT.PAD_TOP + 60;
    glass.setPaneSize(p.k, paneW, p.h);
  }
}

// The pick pane: its size, and where each star goes (left of each name).
function sizePickPane() {
  const w = Math.round(Math.min(LAYOUT.PICK_MAX_W, Math.max(LAYOUT.PANE_MIN_W, stageW * LAYOUT.PICK_W_RATIO)));
  const band = Math.round(w * GLASS.PICK_BAND_RATIO);
  pick.grid.classList.toggle('two', w < LAYOUT.PICK_TWO_COLUMNS_BELOW);
  pick.el.style.display = '';
  pick.el.style.width = w + 'px';
  pick.inner.style.minHeight = LAYOUT.PICK_MIN_H + 'px';
  pick.inner.style.paddingTop = LAYOUT.PAD_TOP + 'px';
  pick.inner.style.paddingBottom = LAYOUT.PAD_BOTTOM + 'px';
  pick.inner.style.paddingLeft = (band + 24) + 'px';
  pick.inner.style.paddingRight = '28px';
  const h = pick.el.offsetHeight;
  pick.h = h > 0 ? h : LAYOUT.PICK_MIN_H;
  pick.w = w;
  for (const s of pick.services) {
    // offsets are from the pane element (the nearest positioned box)
    s.x = s.btn.offsetLeft + LAYOUT.STAR_X;
    s.y = pick.h - (s.btn.offsetTop + s.btn.offsetHeight / 2);
  }
  glass.setPaneSize(PICK, w, pick.h, { bandRatio: GLASS.PICK_BAND_RATIO, kiku: false });
}

let lightZ = 0; // the plane the main light hangs in front of (the nearest pane)

// ?closeup=1: the front result pane alone, centred, filling most of the window.
function layoutCloseup() {
  sizeResultPanes(LAYOUT.PANE_MAX_W);
  const d = LAYOUT.CAMERA_DISTANCE;
  const front = panes[0];
  const scale = Math.max(0.5, Math.min((stageW * LAYOUT.CLOSEUP_FILL) / paneW, (stageH * 0.9) / front.h));
  all.forEach((p, k) => { if (k !== 0) placeAt(k, null); });
  const z = d * (1 - 1 / scale);
  placeAt(0, new THREE.Vector3(0, 0, z));
  lightZ = z;
  dirty = true;
}

function layout() {
  if (closeup) return layoutCloseup();
  sizePickPane();
  const ratio = stageW < 560 ? LAYOUT.PANE_W_RATIO_NARROW : LAYOUT.PANE_W_RATIO;
  sizeResultPanes(Math.round(Math.min(LAYOUT.PANE_MAX_W, Math.max(LAYOUT.PANE_MIN_W, stageW * ratio))));

  if (state.view === 'pick') {
    panes.forEach((p) => placeAt(p.k, null));
    placeAt(PICK, new THREE.Vector3(0, 0, 0));
    lightZ = 0;
    dirty = true;
    return;
  }
  placeAt(PICK, null);
  layoutResult();
}

// Result panes: each one starts just under the text of the pane behind it.
// Worked out in screen px so the perspective does not let a near pane cover text.
function layoutResult() {
  const d = LAYOUT.CAMERA_DISTANCE;
  const present = panes.filter((p) => p.present);  // front to back
  panes.forEach((p) => { if (!p.present) placeAt(p.k, null); });
  if (!present.length) { dirty = true; return; }

  const sinT = Math.sin(Math.abs(turnOf(0)));
  const info = present.map((p, i) => {
    const z = -i * LAYOUT.DEPTH_STEP - (p.gonePush ? LAYOUT.GONE_PUSH : 0);
    const half = (paneW / 2) * sinT;
    return { z, sL: d / (d - (z - half)), sR: d / (d - (z + half)), sC: d / (d - z) };
  });
  const lowest = (y, s) => Math.min(y * s.sL, y * s.sR);
  const topWorld = (screenTop, s) => (screenTop >= 0 ? screenTop / s.sR : screenTop / s.sL);
  const n = present.length;

  // world top edge per pane, and the height from the back pane's top to the front pane's bottom
  const stack = (start, squeeze) => {
    const tops = new Array(n);
    let top = start;
    for (let i = n - 1; i >= 0; i--) {
      const s = info[i];
      tops[i] = topWorld(top, s);
      if (i > 0) {
        const textLow = lowest(tops[i] - present[i].contentBottom, s);
        top = top - (top - textLow + LAYOUT.GAP) * squeeze;
      }
    }
    const bottom = lowest(tops[0] - present[0].h, info[0]);
    return { tops, height: start - bottom };
  };

  const avail = stageH - LAYOUT.MARGIN * 2;
  let squeeze = 1;
  let st = stack(0, 1);
  if (st.height > avail && n > 1) {
    const frontOnly = stack(0, 0).height;          // all panes share the top: only the front pane's height
    const steps = st.height - frontOnly;
    squeeze = Math.max(0.3, (avail - frontOnly) / Math.max(steps, 1));
    st = stack(0, squeeze);
  }
  st = stack(st.height / 2, squeeze);
  st = stack(st.height / 2, squeeze);

  const stepX = Math.min(LAYOUT.STEP_X_MAX, stageW * LAYOUT.STEP_X_RATIO);
  present.forEach((p, i) => {
    const s = info[i];
    placeAt(p.k, new THREE.Vector3(((n - 1) / 2 - i) * stepX / s.sC, st.tops[i] - p.h / 2, s.z));
  });
  lightZ = info[0].z;
  dirty = true;
}

// Hide the text of a far pane where a nearer pane covers it (DOM is always on top of the canvas).
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _o = new THREE.Vector3();
const _c = new THREE.Vector3();
const _t = new THREE.Vector3();
function outline(w, h) {
  const r = GLASS.RADIUS;
  const pts = [];
  const corners = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 90], [-w / 2 + r, -h / 2 + r, 180], [w / 2 - r, -h / 2 + r, 270]];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= 4; i++) {
      const a = THREE.MathUtils.degToRad(a0 + i * 22.5);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return pts;
}
function updateMasks() {
  camera.getWorldPosition(_c);
  for (const p of panes) {
    let path = '';
    if (anim[p.k].op > 0.01) {
      const far = objects[p.k];
      _n.set(0, 0, 1).transformDirection(far.matrixWorld);
      _o.setFromMatrixPosition(far.matrixWorld);
      _m.copy(far.matrixWorld).invert();
      for (const q of panes) {
        if (q === p || anim[q.k].op < 0.5 || anim[q.k].cur.z <= anim[p.k].cur.z) continue;
        const near = objects[q.k];
        let d = '';
        for (const [x, y] of outline(paneW, q.h)) {
          _v.set(x, y, 0).applyMatrix4(near.matrixWorld).sub(_c);
          const t = _t.copy(_o).sub(_c).dot(_n) / _v.dot(_n);
          _v.multiplyScalar(t).add(_c).applyMatrix4(_m);
          const mx = (_v.x + paneW / 2).toFixed(1);
          const my = (p.h / 2 - _v.y).toFixed(1);
          d += (d ? 'L' : 'M') + mx + ' ' + my;
        }
        path += d + 'Z';
      }
    }
    const svg = path
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="${paneW}" height="${p.h}" viewBox="0 0 ${paneW} ${p.h}" preserveAspectRatio="none"><mask id="m"><rect width="${paneW}" height="${p.h}" fill="white"/><path d="${path}" fill="black"/></mask><rect width="${paneW}" height="${p.h}" fill="black" mask="url(#m)"/></svg>`
      : '';
    if (svg !== p.mask) {
      p.mask = svg;
      const url = svg ? `url("data:image/svg+xml,${encodeURIComponent(svg)}")` : 'none';
      p.inner.style.webkitMaskImage = url;
      p.inner.style.maskImage = url;
    }
  }
}

// Lights
const light = new THREE.Vector3(-200, 160, GLASS.LIGHT_HEIGHT);
const fill = new THREE.Vector3();
let pointer = null;
let idleT = 0;
window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  pointer = { x: e.clientX, y: e.clientY };
});
document.addEventListener('pointerleave', () => { pointer = null; });
document.documentElement.addEventListener('mouseleave', () => { pointer = null; });

// The light sits LIGHT_HEIGHT in front of the nearest pane, over the point under the pointer.
function lightTarget(out, rect) {
  const s = LAYOUT.CAMERA_DISTANCE / (LAYOUT.CAMERA_DISTANCE - lightZ); // screen px per world unit there
  let sx, sy;
  if (reducedMotion.matches) {
    sx = -stageW * 0.28;
    sy = stageH * 0.42;
  } else if (pointer) {
    sx = pointer.x - rect.left - stageW / 2;
    sy = stageH / 2 - (pointer.y - rect.top);
  } else {
    const a = (idleT / GLASS.LIGHT_IDLE_PERIOD) * Math.PI * 2;
    sx = Math.cos(a) * stageW * 0.38;
    sy = Math.sin(a) * stageH * 0.34;
  }
  return out.set(sx / s, sy / s, lightZ + GLASS.LIGHT_HEIGHT);
}

const _target = new THREE.Vector3();
let last = performance.now();
let frameErrorShown = false;

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (mode !== 'gl') return;
  runStep(now, dt);
}

function runStep(now, dt) {
  try {
    step(now, dt);
  } catch (err) {
    if (!frameErrorShown) console.error('[kiriko] frame failed', err);
    frameErrorShown = true;
  }
}

// Place and draw once, right now (load, and changes while the tab is hidden).
function renderNow() {
  if (mode !== 'gl') return;
  dirty = true;
  runStep(performance.now(), 0);
}

function step(now, dt) {
  const reduced = reducedMotion.matches;
  const instant = reduced || document.hidden;

  // the stage changed size since the last frame: catch up now, before drawing
  const rect = ui.stage.getBoundingClientRect();
  if (Math.abs(rect.width - stageW) > 0.5 || Math.abs(rect.height - stageH) > 0.5) resize();

  let moving = false;
  for (const a of anim) {
    if (a.t0 < 0) continue;
    const t = instant ? 1 : Math.min(1, (now - a.t0) / LAYOUT.MOVE_MS);
    const e = ease(t);
    a.cur.lerpVectors(a.from, a.to, e);
    a.op = a.opFrom + (a.opTo - a.opFrom) * e;
    if (t >= 1) a.t0 = -1;
    moving = true;
  }

  let fading = false;
  for (const p of all) {
    if (p.fade === p.fadeTarget) continue;
    const fadeStep = instant ? 1 : (dt * 1000) / GLASS.FADE_MS;
    p.fade = p.fadeTarget > p.fade ? Math.min(p.fadeTarget, p.fade + fadeStep) : Math.max(p.fadeTarget, p.fade - fadeStep);
    fading = true;
  }

  let cutting = false;
  for (const s of pick.services) {
    if (s.amount === s.target) continue;
    const cutStep = instant ? 1 : (dt * 1000) / GLASS.STAR_MS;
    s.amount = s.target > s.amount ? Math.min(s.target, s.amount + cutStep) : Math.max(s.target, s.amount - cutStep);
    cutting = true;
  }

  if (reduced && !moving && !fading && !cutting && !dirty) return;

  if (!reduced) idleT += dt;
  lightTarget(_target, rect);
  if (reduced || dt === 0) light.copy(_target);
  else light.lerp(_target, 1 - Math.exp(-dt * GLASS.LIGHT_FOLLOW));
  fill.set(-stageW * 0.65, stageH * 0.75, lightZ + 520);
  glass.setLights(light, fill);

  all.forEach((p, k) => {
    const a = anim[k];
    const shown = a.op > 0.002;
    glass.setVisible(k, shown);
    glass.setPaneTransform(k, a.cur, turnOf(k));
    glass.setOpacity(k, a.op);
    const f = p.fade;
    glass.setFade(k, f * f * (3 - 2 * f));
    const obj = objects[k];
    obj.visible = shown;
    obj.position.copy(a.cur);
    obj.rotation.set(0, turnOf(k), 0);
    p.el.style.opacity = a.op >= 0.999 ? '' : a.op.toFixed(3);
    p.el.style.pointerEvents = a.opTo === 1 ? 'auto' : 'none'; // the CSS3D view itself has pointer-events: none
  });
  glass.setStars(PICK, pick.services.map((s) => {
    const e = s.amount;
    return { x: s.x, y: s.y, amount: e * e * (3 - 2 * e) };
  }));

  // DOM first (its style strings are cached, so this is cheap every frame), then the glass,
  // so the text and the panes always come from the same positions
  cssScene.updateMatrixWorld();
  css.render(cssScene, camera);
  if ((moving || dirty) && !closeup) updateMasks();
  glass.setViewport(window.innerWidth, window.innerHeight, rect.left, rect.top);
  glass.render(camera);
  dirty = false;
}

function startLoop() {
  if (raf) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}
function stopLoop() {
  cancelAnimationFrame(raf);
  raf = 0;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopLoop();
  else if (mode === 'gl') { dirty = true; startLoop(); }
});
reducedMotion.addEventListener('change', () => { dirty = true; });

// ---------------------------------------------------------------------------
// Without WebGL2: frosted panes in plain CSS, same DOM
// ---------------------------------------------------------------------------
function layoutFlat() {
  const TOP = [410, 270, 150, 40];
  const onPick = state.view === 'pick';
  pick.el.classList.toggle('away', !onPick);
  pick.el.style.top = '80px';
  pick.el.style.transform = 'rotateY(-6deg)';
  panes.forEach((p) => {
    p.el.classList.toggle('away', !p.present);
    const z = -(p.k * 170) - (p.gonePush ? 110 : 0);
    p.el.style.top = TOP[p.k] + 'px';
    p.el.style.zIndex = String(MAX_PANES - p.k); // the front pane on top; the DOM keeps front-to-back order
    p.el.style.transform = `translateZ(${z}px) rotateY(-14deg)`;
  });
}

function enterFlat() {
  if (mode === 'flat') return;
  mode = 'flat';
  stopLoop();
  ui.stage.classList.add('flat');
  ui.canvas.style.display = 'none';
  if (css) css.domElement.style.display = 'none';
  for (const p of panes.concat([pick])) {
    p.el.removeAttribute('style');
    p.inner.removeAttribute('style');
    ui.flat.append(p.el);
  }
  layoutFlat();
}

// ---------------------------------------------------------------------------

if (hasWebGL2()) {
  try {
    startGL();
  } catch (err) {
    console.error('[kiriko] WebGL setup failed', err);
    enterFlat();
  }
} else {
  enterFlat();
}
update();
renderNow();           // place the panes and draw the first frame without waiting for a frame callback
if (mode === 'gl') startLoop();
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    if (mode !== 'gl') return;
    layout();
    renderNow();
  });
}
