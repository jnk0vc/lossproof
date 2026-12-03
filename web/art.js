// Line drawings of the things you hold, the logo tiles, and the red pen's cross and clock.
import { LOGOS } from './logos.js';

const T = '#EEF1F6'; // pale tint fill
const S = 'stroke="#1B1F2A" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';

const svg = (w, body) =>
  `<svg viewBox="0 0 ${w} 160" width="${w}" height="160" aria-hidden="true" class="art">${body}</svg>`;

/** One drawing per `art` kind of web/model.js. */
export const ART = {
  phone: svg(100, `
    <rect x="14" y="4" width="72" height="152" rx="17" fill="#fff" ${S}/>
    <rect x="21" y="11" width="58" height="138" rx="11" fill="${T}" ${S} stroke-width="2"/>
    <rect x="39" y="17" width="22" height="7" rx="3.5" fill="#1B1F2A" stroke="none"/>
    <path d="M42 141 H58" ${S} stroke-width="2.5" fill="none"/>
    <path d="M11 38 V50 M11 58 V72 M89 46 V66" ${S} fill="none"/>`),
  laptop: svg(220, `
    <rect x="32" y="14" width="156" height="106" rx="9" fill="#fff" ${S}/>
    <rect x="40" y="22" width="140" height="90" rx="4" fill="${T}" ${S} stroke-width="2"/>
    <path d="M12 122 H208 L200 140 Q198 144 192 144 H28 Q22 144 20 140 Z" fill="#fff" ${S}/>
    <path d="M96 122 Q98 128 104 128 H116 Q122 128 124 122" fill="none" ${S} stroke-width="2"/>`),
  sim: svg(120, `
    <path d="M36 18 H74 L96 40 V136 Q96 144 88 144 H36 Q28 144 28 136 V26 Q28 18 36 18 Z" fill="#fff" ${S}/>
    <rect x="42" y="62" width="40" height="50" rx="6" fill="${T}" ${S} stroke-width="2.5"/>
    <path d="M42 79 H56 M68 79 H82 M42 95 H56 M68 95 H82 M62 62 V112" fill="none" ${S} stroke-width="2"/>`),
  id: svg(200, `
    <rect x="10" y="30" width="180" height="112" rx="11" fill="#fff" ${S}/>
    <rect x="24" y="50" width="54" height="70" rx="5" fill="${T}" ${S} stroke-width="2.5"/>
    <circle cx="51" cy="75" r="11" fill="#fff" ${S} stroke-width="2.5"/>
    <path d="M33 118 Q36 96 51 96 Q66 96 69 118" fill="#fff" ${S} stroke-width="2.5"/>
    <path d="M94 62 H170 M94 82 H156 M94 102 H164 M94 122 H136" fill="none" ${S} stroke-width="2.5"/>`),
  seckey: svg(120, `
    <rect x="44" y="10" width="32" height="34" rx="3" fill="${T}" ${S}/>
    <rect x="51" y="20" width="6" height="6" fill="#1B1F2A" stroke="none"/>
    <rect x="63" y="20" width="6" height="6" fill="#1B1F2A" stroke="none"/>
    <rect x="34" y="42" width="52" height="108" rx="14" fill="#fff" ${S}/>
    <circle cx="60" cy="88" r="13" fill="${T}" ${S} stroke-width="2.5"/>
    <circle cx="60" cy="132" r="5" fill="#fff" ${S} stroke-width="2.5"/>`),
  envelope: svg(200, `
    <rect x="16" y="34" width="168" height="110" rx="9" fill="#fff" ${S}/>
    <path d="M20 42 L100 102 L180 42" fill="${T}" ${S}/>
    <path d="M22 140 L80 88 M178 140 L120 88" fill="none" ${S} stroke-width="2"/>`),
  key: svg(200, `
    <circle cx="62" cy="80" r="36" fill="#fff" ${S}/>
    <circle cx="62" cy="80" r="13" fill="${T}" ${S} stroke-width="2.5"/>
    <path d="M97 72 H184 Q190 72 190 78 V82 Q190 88 184 88 H176 V104 H162 V88 H152 V100 H138 V88 H97" fill="#fff" ${S}/>`)
};

// Services simple-icons does not carry: a letter tile, and a drawn building for the bank.
const LETTER = {
  microsoft: { text: 'M', color: '#0067B8' },
  slack: { text: 'S', color: '#4A154B' },
  aws: { text: 'aws', color: '#E68A00' }
};
const BANK = `<svg viewBox="0 0 24 24" class="logo" aria-hidden="true"><g fill="none" stroke="#2E5AAC" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">
  <path d="M3 9 L12 4 L21 9 Z" fill="#2E5AAC"/><path d="M5 11 V17 M9.7 11 V17 M14.3 11 V17 M19 11 V17"/><path d="M3 19.5 H21"/></g></svg>`;

/** The mark inside a tile. */
export function logoMarkup(id) {
  const l = LOGOS[id];
  if (l) return `<svg viewBox="0 0 24 24" class="logo" aria-hidden="true"><path d="${l.path}" fill="${l.hex}"/></svg>`;
  if (id === 'bank') return BANK;
  const t = LETTER[id] ?? { text: id.charAt(0).toUpperCase(), color: '#1B1F2A' };
  return `<span class="letter${t.text.length > 1 ? ' small' : ''}" style="color:${t.color}">${t.text}</span>`;
}

/** A small seeded random source, so each id gets the same pen strokes every time. */
function rng(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const jitter = (seed) => {
  const r = rng(seed);
  return (n) => (r() - 0.5) * 2 * n;
};

/** Two slightly bent strokes, drawn a little past the tile (viewBox 0..120 over the tile at 14px inset). */
export function crossMarkup(id) {
  const j = jitter(id);
  const rot = j(7).toFixed(1);
  const dx = j(4).toFixed(1);
  const dy = j(4).toFixed(1);
  const a = `M${(6 + j(5)).toFixed(1)} ${(10 + j(5)).toFixed(1)} Q${(58 + j(10)).toFixed(1)} ${(54 + j(10)).toFixed(1)} ${(112 + j(5)).toFixed(1)} ${(110 + j(5)).toFixed(1)}`;
  const b = `M${(110 + j(5)).toFixed(1)} ${(8 + j(5)).toFixed(1)} Q${(64 + j(10)).toFixed(1)} ${(62 + j(10)).toFixed(1)} ${(10 + j(5)).toFixed(1)} ${(114 + j(5)).toFixed(1)}`;
  return `<svg class="x" viewBox="0 0 120 120" aria-hidden="true" style="transform: translate(${dx}px, ${dy}px) rotate(${rot}deg)">
    <g filter="url(#pen)"><path class="a" pathLength="1" d="${a}"/><path class="b" pathLength="1" d="${b}"/></g></svg>`;
}

/** A small clock on the tile's top right corner: a loop that does not quite close, then two hands. */
export function clockMarkup(id) {
  const j = jitter(id + ':clock');
  const r = 14 + j(1);
  const start = -1.9 + j(0.3); // radians; the loop overshoots its start a little
  const end = start + Math.PI * 2 + 0.35 + j(0.15);
  const pt = (t, rr = r) => `${(20 + rr * Math.cos(t)).toFixed(1)} ${(20 + rr * Math.sin(t)).toFixed(1)}`;
  const steps = 8;
  let loop = `M${pt(start)}`;
  for (let k = 1; k <= steps; k += 1) {
    const t = start + ((end - start) * k) / steps;
    const mid = start + ((end - start) * (k - 0.5)) / steps;
    loop += ` Q${pt(mid, r / Math.cos((end - start) / steps / 2) + j(0.8))} ${pt(t, r + j(0.6))}`;
  }
  const hour = `M20 20 L${(20 + j(1.5)).toFixed(1)} ${(11 + j(1)).toFixed(1)}`;
  const minute = `M20 20 L${(28 + j(1)).toFixed(1)} ${(24 + j(1.5)).toFixed(1)}`;
  return `<svg class="clock" viewBox="0 0 40 40" aria-hidden="true" style="transform: rotate(${j(8).toFixed(1)}deg)">
    <circle class="face" cx="20" cy="20" r="${(r + 1).toFixed(1)}"/>
    <g filter="url(#pen)"><path class="c" pathLength="1" d="${loop}"/><path class="h" pathLength="1" d="${hour}"/><path class="m" pathLength="1" d="${minute}"/></g></svg>`;
}
