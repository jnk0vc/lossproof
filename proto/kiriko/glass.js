// Edo kiriko glass panes drawn with WebGL2 and hand-written shaders.
// Every pane reads "what has been drawn so far" as its background, so the cuts on a
// near pane refract the panes and the sky behind it.

import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Tuning. Lengths are CSS px on the pane surface. "Slope" is tan(facet angle).
// ---------------------------------------------------------------------------
export const GLASS = {
  RADIUS: 28,              // pane corner radius
  BAND_RATIO: 0.32,        // width of the coloured (kise) band, share of pane width

  KAGOME_SPACING: 26,      // distance between parallel grooves
  KAGOME_WIDTH: 9,         // groove width
  KAGOME_SLOPE: 0.58,      // facet steepness of the basket weave grooves

  DIVIDER_GAP: 15,         // distance between the two thick border grooves (centre to centre)
  DIVIDER_WIDTH: 12,       // width of each border groove
  DIVIDER_SLOPE: 0.7,

  RING_INSET: 19,          // thin groove that runs around the pane, distance from the edge
  RING_WIDTH: 5,
  RING_SLOPE: 0.5,

  TEXT_LINE_INSET: 27,     // clear groove along the top and bottom of the text side, distance from the edge
  TEXT_LINE_WIDTH: 4,
  TEXT_LINE_SLOPE: 0.55,

  KIKU_RAYS: 16,           // chrysanthemum star
  KIKU_RADIUS_RATIO: 0.36, // star radius, share of band width (also kept inside the band)
  KIKU_WIDTH: 11,          // widest point of one ray
  KIKU_SLOPE: 0.62,
  KIKU_KAGOME_UNDER: 0.6,  // how much of the basket weave is left inside the star
  KIKU_INTO_TEXT: 12,      // the rays pointing right run this far past the border grooves

  PICK_BAND_RATIO: 0.14,   // pick screen: narrow basket weave strip on the left
  STAR_MAX: 20,            // pick screen: one small star per service
  STAR_RADIUS: 18,
  STAR_RAYS: 12,
  STAR_WIDTH: 5,           // widest point of one ray
  STAR_MS: 400,            // a star is cut in (or filled) over this time

  BEVEL_WIDTH: 10,         // chamfer on the pane edge
  BEVEL_SLOPE: 0.9,        // steepness at the very edge
  EDGE_TINT: '#1f5a52',    // glass seen edge-on: thin dark green line on the bottom and right
  EDGE_TINT_WIDTH: 2.2,
  EDGE_TINT_OPACITY: 0.45,

  SAND_DEPTH: 0.16,        // frosted grain on the text side (depth in px)
  SAND_SCALE: 1.7,         // grain size

  CASING_DEPTH: 1.15,      // thickness of the coloured layer; cuts deeper than this are clear
  RURI: '#1634b2',         // coloured layer
  RURI_OPACITY: 0.0,       // 0 = colourless cut glass (was 0.86 for ruri blue)
  CASING_VARIATION: 0.14,  // uneven thickness of the coloured layer
  CASING_GLOW: 0.32,       // light coming through from inside the coloured layer
  FOG: '#a9b3c6',          // coloured layer once the pane has no way in
  FOG_OPACITY: 0.5,

  // The room around the glass (never drawn, only seen in the cut faces)
  ENV_REFRACT: 0.62,       // how strongly cut faces show the room through the glass
  ENV_REFLECT: 0.28,       // how strongly cut faces mirror the room
  ENV_FLAT: 0.03,          // the same on uncut coloured glass
  ENV_BEND: 2.4,           // how far a cut face turns the view (refraction, exaggerated)
  ENV_DISPERSION: 0.1,     // red/blue split of that turn: rainbow only on light/dark borders
  ENV_SPIN: 0.0016,        // room turn per px of light movement (radians)
  ENV_SHIFT: 0.0005,       // room slide per px of light movement
  ENV_PARALLAX: 0.0014,    // room turn per px across the pane, so light runs along a groove
  ENV_DARK: '#9aa5b6',     // dark parts of the room (neutral grey for colourless glass; was #3f63c9 with the blue casing)
  ENV_WINDOW: 1.3,         // brightness of the window strips

  REFRACT_PX: 46,          // background shift at a facet tilted fully sideways
  DEPTH_REFRACT: 0.9,      // extra shift in deep cuts
  DISPERSION: 0.14,        // red/blue split of the shift

  FROST_LOD: 4.6,          // blur of the text side (mip level at 1x)
  BAND_LOD: 1.6,           // blur seen through the uncut coloured glass
  VEIL: [0.66, 0.6, 0.56, 0.52, 0.62], // white over the text side: result panes front to back, then the pick pane
  VEIL_GONE: 0.44,

  LIGHT_HEIGHT: 150,       // main light height above the front pane (px)
  LIGHT_FOLLOW: 4.0,       // how fast the light catches up with the pointer (1/s)
  LIGHT_IDLE_PERIOD: 8,    // seconds per turn when there is no pointer
  LIGHT_MAIN: 1.6,         // main light strength
  LIGHT_FILL: 0.45,        // fixed light strength
  SHININESS: 150,
  SHEEN: 0.06,             // broad soft lobe around each highlight
  IRIDESCENCE: 0.22,       // rainbow mixed into highlights
  SIDE_SHADE: 0.08,        // one side of each groove lighter, the other darker
  FACET_DARK: 0.04,        // steep facets slightly darker
  EDGE_LINE: 0.55,         // one-pixel white edge

  SHADOW_ALPHA: 0.14,
  SHADOW_Y: 28,
  SHADOW_BLUR: 60,

  FADE_MS: 500             // cut fills in / colour clouds over
};

const f = (x) => {
  const s = String(x);
  return s.includes('.') || s.includes('e') ? s : s + '.0';
};
const hexVec = (hex) => {
  const c = new THREE.Color(hex); // sRGB values, used as is (no colour management in these shaders)
  const h = c.getHexString();
  const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return `vec3(${v.map((n) => n.toFixed(4)).join(', ')})`;
};

function defines() {
  const G = GLASS;
  return {
    RADIUS: f(G.RADIUS),
    K_S: f(G.KAGOME_SPACING), K_HW: f(G.KAGOME_WIDTH / 2), K_SLOPE: f(G.KAGOME_SLOPE),
    D_GAP: f(G.DIVIDER_GAP), D_HW: f(G.DIVIDER_WIDTH / 2), D_SLOPE: f(G.DIVIDER_SLOPE),
    R_IN: f(G.RING_INSET), R_HW: f(G.RING_WIDTH / 2), R_SLOPE: f(G.RING_SLOPE),
    STAR_MAX: String(Math.round(G.STAR_MAX)), STAR_R: f(G.STAR_RADIUS), STAR_N: f(G.STAR_RAYS), STAR_HW: f(G.STAR_WIDTH / 2),
    TL_IN: f(G.TEXT_LINE_INSET), TL_HW: f(G.TEXT_LINE_WIDTH / 2), TL_SLOPE: f(G.TEXT_LINE_SLOPE),
    KIKU_N: f(G.KIKU_RAYS), KIKU_HW: f(G.KIKU_WIDTH / 2), KIKU_SLOPE: f(G.KIKU_SLOPE), KIKU_UNDER: f(G.KIKU_KAGOME_UNDER),
    BEV_W: f(G.BEVEL_WIDTH), BEV_S: f(G.BEVEL_SLOPE),
    ETINT: hexVec(G.EDGE_TINT), ETINT_W: f(G.EDGE_TINT_WIDTH), ETINT_A: f(G.EDGE_TINT_OPACITY),
    SAND_D: f(G.SAND_DEPTH), SAND_SC: f(G.SAND_SCALE),
    CASING: f(G.CASING_DEPTH), RURI: hexVec(G.RURI), RURI_A: f(G.RURI_OPACITY), FOGC: hexVec(G.FOG), FOG_A: f(G.FOG_OPACITY),
    CASING_VAR: f(G.CASING_VARIATION), CASING_GLOW: f(G.CASING_GLOW),
    ENV_RFR: f(G.ENV_REFRACT), ENV_RFL: f(G.ENV_REFLECT), ENV_FLAT: f(G.ENV_FLAT), ENV_BEND: f(G.ENV_BEND),
    ENV_DISP: f(G.ENV_DISPERSION), ENV_PAR: f(G.ENV_PARALLAX), ENV_DARK: hexVec(G.ENV_DARK), ENV_WIN: f(G.ENV_WINDOW),
    REFR: f(G.REFRACT_PX), DREFR: f(G.DEPTH_REFRACT), DISP: f(G.DISPERSION),
    FROST_LOD: f(G.FROST_LOD), BAND_LOD: f(G.BAND_LOD), VEIL_GONE: f(G.VEIL_GONE),
    SHINE: f(G.SHININESS), SHEEN: f(G.SHEEN), IRI: f(G.IRIDESCENCE),
    SIDE: f(G.SIDE_SHADE), FDARK: f(G.FACET_DARK), EDGE: f(G.EDGE_LINE)
  };
}

// ---------------------------------------------------------------------------
// Shaders (GLSL ES 3.00 via THREE.GLSL3; three adds the precision lines)
// ---------------------------------------------------------------------------

// The sky, in viewport CSS px, matching the CSS background of the page.
const SKY_GLSL = /* glsl */ `
uniform vec2 uView;     // viewport size (CSS px)
uniform vec2 uOrigin;   // top-left of the stage inside the viewport (CSS px)
uniform vec2 uRes;      // drawing buffer size (device px)
uniform float uDpr;

vec2 pagePx() {
  vec2 fc = gl_FragCoord.xy / uDpr;
  return uOrigin + vec2(fc.x, uRes.y / uDpr - fc.y);
}
float farCorner(vec2 c) {
  vec2 d = max(c, uView - c);
  return length(d);
}
vec3 glowLayer(vec3 under, vec3 col, vec2 at, float stop, vec2 p) {
  vec2 c = at * uView;
  float t = length(p - c) / (farCorner(c) * stop);
  return mix(under, col, clamp(1.0 - t, 0.0, 1.0));
}
vec3 sky(vec2 p) {
  vec3 col = vec3(0.9333, 0.9569, 0.9843);                                  // #eef4fb
  col = glowLayer(col, vec3(0.7882, 0.9490, 0.9176), vec2(0.30, 1.00), 0.48, p); // #c9f2ea
  col = glowLayer(col, vec3(0.8510, 0.8235, 1.0000), vec2(0.92, 0.82), 0.42, p); // #d9d2ff
  col = glowLayer(col, vec3(0.7490, 0.8902, 1.0000), vec2(0.78, 0.18), 0.46, p); // #bfe3ff
  return col;
}
`;

const QUAD_VERT = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const SKY_FRAG = /* glsl */ `
${SKY_GLSL}
out vec4 fragColor;
void main() {
  fragColor = vec4(sky(pagePx()), 0.0);   // alpha 0: nothing of ours covers the page here
}
`;

const COPY_FRAG = /* glsl */ `
uniform sampler2D uSrc;
out vec4 fragColor;
void main() {
  fragColor = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
}
`;

// To the canvas: only what the panes and shadows add over the sky, premultiplied,
// so the CSS sky under the canvas shows through everywhere else.
const FINAL_FRAG = /* glsl */ `
${SKY_GLSL}
uniform sampler2D uSrc;
out vec4 fragColor;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec4 c = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
  float a = clamp(c.a, 0.0, 1.0);
  vec3 pre = max(c.rgb - sky(pagePx()) * (1.0 - a), vec3(0.0));
  pre += (hash12(gl_FragCoord.xy) - 0.5) / 255.0 * a;   // dither against banding
  fragColor = vec4(pre, a);
}
`;

const SHADOW_VERT = /* glsl */ `
out vec2 vP;
uniform vec2 uQuad;
void main() {
  vP = position.xy * uQuad;          // px, centred on the shadow quad
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHADOW_FRAG = /* glsl */ `
in vec2 vP;
uniform vec2 uHalf;      // pane half size
uniform float uShiftY;   // shadow offset (the pane sits this much higher)
uniform float uAlpha;
uniform float uBlur;
out vec4 fragColor;
float sdRR(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main() {
  float d = sdRR(vP, uHalf, RADIUS);
  float a = uAlpha * (1.0 - smoothstep(-uBlur * 0.45, uBlur, d));
  float underPane = sdRR(vP - vec2(0.0, uShiftY), uHalf, RADIUS);
  a *= smoothstep(-3.0, 1.0, underPane);   // like box-shadow: nothing under the pane itself
  fragColor = vec4(0.1176, 0.2353, 0.4706, a); // rgb(30, 60, 120)
}
`;

const PANE_VERT = /* glsl */ `
out vec2 vUv;
out vec3 vWorld;
out vec3 vT;
out vec3 vB;
out vec3 vN;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  mat3 m = mat3(modelMatrix);
  vT = normalize(m[0]);
  vB = normalize(m[1]);
  vN = normalize(m[2]);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const PANE_FRAG = /* glsl */ `
in vec2 vUv;
in vec3 vWorld;
in vec3 vT;
in vec3 vB;
in vec3 vN;
out vec4 fragColor;

uniform sampler2D uBg;
uniform vec2 uRes;
uniform float uDpr;
uniform vec2 uSize;       // pane size (px)
uniform float uBand;      // band width (px)
uniform vec2 uKiku;       // star centre (px, from bottom-left)
uniform float uKikuR;     // star radius
uniform float uKikuReach; // length of the rays pointing right, in star radii
uniform float uShift;     // basket weave offset, differs per pane
uniform float uFade;      // 0 = cut and coloured, 1 = no way in
uniform float uVeil;
uniform vec3 uLight1;
uniform vec3 uLight2;
uniform float uL1;
uniform float uL2;
uniform float uEnvRot;    // the room turns and slides with the main light
uniform vec2 uEnvShift;
uniform float uKikuOn;    // 1 = the large star in the band, 0 = none (pick screen)
uniform vec3 uStars[STAR_MAX]; // small stars: x, y (px from bottom-left), how far cut (0..1)
uniform float uOpacity;   // the pane fades out while it leaves

const float TAU = 6.28318531;
const float PI = 3.14159265;

float sdRR(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// V groove: depth at signed distance d from the groove centre line.
float vg(float d, float hw, float slope) {
  return slope * max(hw - abs(d), 0.0);
}
// Signed distance to the nearest of a family of parallel lines.
float lineDist(float t, float s) {
  return (fract(t / s + 0.5) - 0.5) * s;
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 fr = fract(p);
  vec2 u = fr * fr * (3.0 - 2.0 * fr);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// ---- the room around the glass: never drawn, only seen in cut faces ----
// One window: a sector between two radii, with a cross of bars.
float windowStrip(float phi, float rho, float c, float hw, float r0, float r1) {
  float dphi = abs(mod(phi - c + PI, TAU) - PI);
  float a = 1.0 - smoothstep(hw - 0.02, hw + 0.02, dphi);
  float b = smoothstep(r0 - 0.02, r0 + 0.02, rho) * (1.0 - smoothstep(r1 - 0.02, r1 + 0.02, rho));
  float bar1 = smoothstep(0.006, 0.018, dphi * rho);
  float bar2 = smoothstep(0.006, 0.018, abs(rho - 0.5 * (r0 + r1)));
  return a * b * bar1 * bar2;
}
// d: direction (unit). par: extra turn that depends on where on the pane we are.
vec3 room(vec3 d, float par) {
  float back = step(d.z, 0.0);                        // behind the glass gets a turned copy
  vec2 q = d.xy / (1.0 + abs(d.z)) + uEnvShift;       // 0 straight ahead, 1 at the horizon
  float rho = length(q);
  float phi = atan(q.y, q.x + 1e-5) + uEnvRot + back * 2.1 + par;
  float ph = mod(phi, TAU);

  vec3 col = ENV_DARK;
  vec3 skyTint = mix(mix(vec3(0.75, 0.88, 1.0), vec3(0.85, 0.82, 1.0), smoothstep(1.5, 3.5, ph)),
                     vec3(0.79, 0.95, 0.92), smoothstep(4.0, 5.8, ph));
  col = mix(col, skyTint * 0.9, smoothstep(0.82, 0.95, rho) * 0.85);   // pale sky low down
  col = mix(col, vec3(0.86, 0.91, 0.98), 1.0 - smoothstep(0.1, 0.2, rho)); // and straight ahead

  float w = windowStrip(phi, rho, 0.4, 0.32, 0.24, 0.92);
  w = max(w, windowStrip(phi, rho, 1.95, 0.19, 0.3, 0.8));
  w = max(w, windowStrip(phi, rho, 3.3, 0.36, 0.22, 0.9));
  w = max(w, windowStrip(phi, rho, 5.0, 0.15, 0.36, 1.0));
  col = mix(col, vec3(ENV_WIN), w);

  for (int i = 0; i < 3; i++) {                       // a few small warm lamps
    float pl = float(i) * 2.37 + 1.1;
    float rl = 0.5 + 0.17 * float(i);
    float d2 = rho * rho + rl * rl - 2.0 * rho * rl * cos(phi - uEnvRot * 0.3 - pl);
    col += vec3(1.0, 0.76, 0.46) * exp(-max(d2, 0.0) / 0.0012) * 1.6;
  }
  return col;
}

// Depth of the cut (px) at a point on the pane. x = everything, y = sand grain only.
vec2 cutDepth(vec2 p) {
  float edge = -sdRR(p - uSize * 0.5, uSize * 0.5, RADIUS);   // distance inside from the rim
  float keep = 1.0 - uFade;                                    // cuts fill in when the pane is gone
  float cut = 0.0;

  // chamfer on the rim
  float bev = clamp(1.0 - edge / BEV_W, 0.0, 1.0);
  float bevel = BEV_S * BEV_W * bev * bev * 0.5;

  // thin groove running around the pane
  float inner = smoothstep(R_IN - R_HW - 1.0, R_IN - R_HW + 1.0, edge);
  float insideRing = smoothstep(R_IN + R_HW, R_IN + R_HW + 2.0, edge);
  cut = max(cut, vg(edge - R_IN, R_HW, R_SLOPE));

  // two thick grooves at the border of the band
  float dA = p.x - (uBand - D_GAP * 0.5);
  float dB = p.x - (uBand + D_GAP * 0.5);
  float divider = max(vg(dA, D_HW, D_SLOPE), vg(dB, D_HW, D_SLOPE));
  cut = max(cut, divider * smoothstep(R_IN, R_IN + R_HW + 2.0, edge));

  // clear grooves along the top and bottom of the text side, out to the rim groove
  float textFrom = smoothstep(uBand + D_GAP * 0.5 - 1.0, uBand + D_GAP * 0.5 + 1.0, p.x);
  float lines = max(vg(uSize.y - p.y - TL_IN, TL_HW, TL_SLOPE), vg(p.y - TL_IN, TL_HW, TL_SLOPE));
  cut = max(cut, lines * textFrom * insideRing);

  // chrysanthemum star; the rays pointing right run past the band into the clear glass
  vec2 k = p - uKiku;
  float r = length(k);
  if (uKikuOn > 0.5) {
    float seg = TAU / KIKU_N;
    float ang = atan(k.y, k.x + 1e-4);                         // avoid atan(0, 0) at the very centre
    float rayAng = floor(ang / seg + 0.5) * seg;
    float ad = ang - rayAng;
    float len = uKikuR * mix(1.0, uKikuReach, smoothstep(0.75, 0.97, cos(rayAng)));
    float rn = clamp(r / len, 0.0, 1.0);
    float perp = r * sin(abs(ad));
    float hw = KIKU_HW * pow(max(sin(PI * rn), 0.0), 0.75);    // pointed at both ends, like a petal
    float star = vg(perp, hw, KIKU_SLOPE) * step(r, len);
    star = max(star, 2.2 * max(1.0 - r * r / 30.0, 0.0));      // small round cut at the centre
    cut = max(cut, star * insideRing);
  }

  // small stars cut next to the chosen names (pick screen); z = how far the cut has grown
  for (int i = 0; i < STAR_MAX; i++) {
    vec3 st = uStars[i];
    if (st.z <= 0.001) continue;
    vec2 ks = p - st.xy;
    float rs2 = dot(ks, ks);
    if (rs2 > STAR_R * STAR_R) continue;
    float rs = sqrt(rs2);
    float sseg = TAU / STAR_N;
    float sa = atan(ks.y, ks.x + 1e-4);
    float sad = sa - floor(sa / sseg + 0.5) * sseg;
    float shw = STAR_HW * pow(max(sin(PI * rs / STAR_R), 0.0), 0.75);
    float sc = vg(rs * sin(abs(sad)), shw, KIKU_SLOPE);
    sc = max(sc, 1.4 * max(1.0 - rs2 / 12.0, 0.0));
    cut = max(cut, sc * st.z);
  }

  // the band: basket weave (kagome)
  float bandEdge = uBand - D_GAP * 0.5 - D_HW;
  float inBand = (1.0 - smoothstep(bandEdge - 1.5, bandEdge + 0.5, p.x)) * insideRing;
  if (inBand > 0.0) {
    vec2 q = p + vec2(uShift * 0.37, uShift);
    float t1 = q.y;
    float t2 = dot(q, vec2(-0.8660254, 0.5));
    float t3 = dot(q, vec2(-0.8660254, -0.5)) + K_S * 0.5;    // half step: lines do not all meet
    float kag = max(vg(lineDist(t1, K_S), K_HW, K_SLOPE),
                max(vg(lineDist(t2, K_S), K_HW, K_SLOPE), vg(lineDist(t3, K_S), K_HW, K_SLOPE)));
    kag *= mix(KIKU_UNDER, 1.0, smoothstep(uKikuR * 0.92, uKikuR * 1.05, r));
    cut = max(cut, kag * inBand);
  }

  // frosted grain on the text side
  float textSide = smoothstep(uBand + D_GAP * 0.5 + D_HW, uBand + D_GAP * 0.5 + D_HW + 3.0, p.x) * inner;
  float sand = 0.0;
  if (textSide > 0.0) {
    sand = (vnoise(p / SAND_SC) * 0.65 + vnoise(p / (SAND_SC * 2.7) + 17.0) * 0.35) * SAND_D * textSide;
  }

  return vec2(cut * keep + bevel + sand, sand);
}

vec3 blurBg(vec2 uv, float lod) {
  float rad = exp2(lod) * 0.85;
  vec2 px = 1.0 / uRes;
  vec3 s = textureLod(uBg, uv, lod).rgb * 0.2;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.78539816 + 0.39269908;
    s += textureLod(uBg, uv + vec2(cos(a), sin(a)) * rad * px, lod).rgb * 0.1;
  }
  return s;
}

float sdPane(vec2 p) {
  return sdRR(p - uSize * 0.5, uSize * 0.5, RADIUS);
}

void main() {
  vec2 p = vUv * uSize;
  float sd = sdPane(p);
  float aa = max(fwidth(sd), 1e-3);
  float cov = clamp(0.5 - sd / aa, 0.0, 1.0);
  if (cov <= 0.0) discard;           // the copied background is already there

  vec2 suv = gl_FragCoord.xy / uRes;
  vec4 bgHere = textureLod(uBg, suv, 0.0);

  // surface: depth and its gradient
  float e = 0.6;
  vec2 c0 = cutDepth(p);
  float hx = cutDepth(p + vec2(e, 0.0)).x - cutDepth(p - vec2(e, 0.0)).x;
  float hy = cutDepth(p + vec2(0.0, e)).x - cutDepth(p - vec2(0.0, e)).x;
  vec2 grad = vec2(hx, hy) / (2.0 * e);
  vec3 nL = normalize(vec3(grad, 1.0));                       // local normal (x right, y up, z out)
  vec3 N = normalize(vT * nL.x + vB * nL.y + vN * nL.z);
  float depth = c0.x - c0.y;                                   // without the grain
  float cutAmt = smoothstep(0.12, 0.9, depth);
  float tilt = length(nL.xy);

  // regions
  float band = 1.0 - smoothstep(uBand - 1.0, uBand + 1.0, p.x);
  float frostAmt = (1.0 - band) * (1.0 - cutAmt);

  // refraction of what is behind: shift the background by the tilt, more in deep cuts
  vec3 tiltV = (viewMatrix * vec4(N - vN, 0.0)).xyz;
  float dn = clamp(depth / 4.0, 0.0, 1.0);
  vec2 off = -tiltV.xy * REFR * (1.0 + DREFR * dn) * uDpr / uRes;
  float lodBias = log2(uDpr);
  float lodCut = mix(BAND_LOD * band, 0.0, cutAmt) + lodBias * 0.5 + uFade * 1.5;
  vec3 refr;
  refr.r = textureLod(uBg, suv + off * (1.0 - DISP), lodCut).r;
  refr.g = textureLod(uBg, suv + off, lodCut).g;
  refr.b = textureLod(uBg, suv + off * (1.0 + DISP), lodCut).b;
  vec3 col = refr;

  // the room seen in the cut faces: through the glass (bent, split by colour) and mirrored
  vec3 V = normalize(cameraPosition - vWorld);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
  float facet = smoothstep(0.12, 0.38, tilt) * (1.0 - 0.85 * uFade);
  float flatMirror = band * (1.0 - facet) * ENV_FLAT;
  if (facet + flatMirror > 0.0) {
    float par = dot(vWorld.xy, vec2(0.8, 0.5)) * ENV_PAR;
    vec3 bend = (N - vN) * ENV_BEND;
    vec3 eR = room(normalize(-V + bend * (1.0 - ENV_DISP)), par);
    vec3 eG = room(normalize(-V + bend), par);
    vec3 eB = room(normalize(-V + bend * (1.0 + ENV_DISP)), par);
    vec3 mirror = room(reflect(-V, N), par);
    col = mix(col, vec3(eR.r, eG.g, eB.b), facet * ENV_RFR);
    col = mix(col, mirror, clamp(facet * ENV_RFL * (0.7 + 0.6 * F) + flatMirror, 0.0, 1.0));
  }

  // coloured layer: thick where uncut, gone where the cut goes through it,
  // a little uneven, and lit a little from inside
  float casing = band * clamp(1.0 - depth / CASING, 0.0, 1.0);
  if (casing > 0.0) {
    vec3 tint = mix(RURI, FOGC, uFade);
    float thick = 1.0 + CASING_VAR * ((vnoise(p / 64.0) - 0.5) * 1.6 + (vnoise(p / 19.0 + 7.0) - 0.5) * 0.7);
    float glow = CASING_GLOW * (0.55 * vnoise(p / 110.0 + 3.0) + 0.45 * (p.y / uSize.y)) * (1.0 - uFade);
    float tintA = clamp(mix(RURI_A, FOG_A, uFade) * thick, 0.0, 0.97);
    float lum = dot(refr, vec3(0.299, 0.587, 0.114));
    vec3 colored = tint * mix(1.0, lum * 1.12, 0.3) * (1.0 + glow) * (2.0 - thick);
    col = mix(col, colored, casing * tintA);
  }

  // frosted text side
  if (frostAmt > 0.0) {
    vec3 fr = blurBg(suv + off * 0.25, FROST_LOD + lodBias + uFade * 0.8);
    fr = mix(fr, vec3(1.0), mix(uVeil, VEIL_GONE, uFade));
    col = mix(col, fr, frostAmt);
  }

  // shading of the cut faces: one side of each groove lighter than the other
  float faceAmt = smoothstep(0.02, 0.25, tilt) * (1.0 - frostAmt * 0.85);
  col *= 1.0 - FDARK * tilt * faceAmt;
  col += SIDE * dot(nL.xy, normalize(vec2(-0.55, 0.83))) * faceAmt;

  // sparkle: sharp highlights on the facets
  vec3 L1 = normalize(uLight1 - vWorld);
  vec3 L2 = normalize(uLight2 - vWorld);
  float d1 = max(dot(N, normalize(L1 + V)), 0.0);
  float d2 = max(dot(N, normalize(L2 + V)), 0.0);
  float spec = uL1 * (pow(d1, SHINE) + SHEEN * pow(d1, 14.0)) + uL2 * (pow(d2, SHINE) + SHEEN * pow(d2, 14.0));
  float specMask = mix(0.08, 1.0, max(cutAmt, smoothstep(0.05, 0.3, tilt)));
  vec3 iri = 0.5 + 0.5 * cos(TAU * (dot(nL.xy, vec2(2.1, 1.3)) + p.x * 0.004 + vec3(0.0, 0.33, 0.67)));
  vec3 specCol = mix(vec3(1.0, 0.99, 0.97), iri, IRI);
  col += specCol * spec * specMask;

  // the rim: glass seen edge-on (dark green) on the bottom and right, a bright line elsewhere
  vec2 ex = vec2(0.5, 0.0);
  vec2 og = vec2(sdPane(p + ex.xy) - sdPane(p - ex.xy), sdPane(p + ex.yx) - sdPane(p - ex.yx));
  og = normalize(og + 1e-6);
  float br = clamp(dot(og, vec2(0.7071, -0.7071)), 0.0, 1.0);
  float rimBand = 1.0 - smoothstep(0.3, ETINT_W, -sd);
  col = mix(col, ETINT, rimBand * pow(br, 0.6) * ETINT_A);
  col += vec3(1.0) * EDGE * (1.0 - smoothstep(0.4, 1.8, -sd)) * (1.0 - 0.8 * br);

  // a pane with no way in clouds over a little
  col = mix(col, mix(col, vec3(0.88, 0.9, 0.94), 0.3), uFade);

  float a = cov * uOpacity;
  fragColor = vec4(mix(bgHere.rgb, col, a), max(bgHere.a, a));
}
`;

// ---------------------------------------------------------------------------

export function hasWebGL2() {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch (e) {
    return false;
  }
}

const LAYER_SKY = 30;
const LAYER_FINAL = 31;

export class GlassScene {
  constructor(canvas, paneCount, onError) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      console.error('[kiriko] shader error', gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(program));
      onError && onError();
    };
    const gl = this.renderer.getContext();
    this.floatOk = !!gl.getExtension('EXT_color_buffer_float');

    this.scene = new THREE.Scene();
    this.size = new THREE.Vector2(1, 1);
    this.dpr = 1;

    const skyUniforms = () => ({
      uView: { value: new THREE.Vector2(1, 1) },
      uOrigin: { value: new THREE.Vector2() },
      uRes: { value: new THREE.Vector2(1, 1) },
      uDpr: { value: 1 }
    });
    const quad = new THREE.PlaneGeometry(2, 2);
    const fullscreen = (material, layer) => {
      const m = new THREE.Mesh(quad, material);
      m.frustumCulled = false;
      m.layers.set(layer);
      this.scene.add(m);
      return m;
    };
    const base = { glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: QUAD_VERT };

    this.skyMat = new THREE.ShaderMaterial({ ...base, uniforms: skyUniforms(), fragmentShader: SKY_FRAG, blending: THREE.NoBlending });
    fullscreen(this.skyMat, LAYER_SKY);

    this.finalMat = new THREE.ShaderMaterial({ ...base, uniforms: { ...skyUniforms(), uSrc: { value: null } }, fragmentShader: FINAL_FRAG, blending: THREE.NoBlending });
    fullscreen(this.finalMat, LAYER_FINAL);

    this.copyMat = new THREE.ShaderMaterial({ ...base, uniforms: { uSrc: { value: null } }, fragmentShader: COPY_FRAG, blending: THREE.NoBlending });
    const copy = fullscreen(this.copyMat, 1);
    copy.renderOrder = 0;
    for (let i = 0; i < paneCount; i++) copy.layers.enable(1 + i);

    const def = defines();
    const plane = new THREE.PlaneGeometry(1, 1);
    this.panes = [];
    for (let i = 0; i < paneCount; i++) {
      const group = new THREE.Group();
      const shadowMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, defines: def, depthTest: false, depthWrite: false,
        vertexShader: SHADOW_VERT, fragmentShader: SHADOW_FRAG,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          uQuad: { value: new THREE.Vector2(1, 1) },
          uHalf: { value: new THREE.Vector2(1, 1) },
          uShiftY: { value: GLASS.SHADOW_Y },
          uAlpha: { value: GLASS.SHADOW_ALPHA },
          uBlur: { value: GLASS.SHADOW_BLUR }
        }
      });
      const shadow = new THREE.Mesh(plane, shadowMat);
      shadow.renderOrder = 1;
      shadow.frustumCulled = false;
      shadow.layers.set(1 + i);
      shadow.position.set(0, -GLASS.SHADOW_Y, -2);

      const paneMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, defines: def, depthTest: false, depthWrite: false,
        vertexShader: PANE_VERT, fragmentShader: PANE_FRAG,
        blending: THREE.NoBlending,
        uniforms: {
          uBg: { value: null },
          uRes: { value: new THREE.Vector2(1, 1) },
          uDpr: { value: 1 },
          uSize: { value: new THREE.Vector2(1, 1) },
          uBand: { value: 100 },
          uKiku: { value: new THREE.Vector2() },
          uKikuR: { value: 60 },
          uKikuReach: { value: 1 },
          uEnvRot: { value: 0 },
          uEnvShift: { value: new THREE.Vector2() },
          uShift: { value: 0 },
          uFade: { value: 0 },
          uVeil: { value: GLASS.VEIL[i] ?? 0.55 },
          uLight1: { value: new THREE.Vector3(0, 0, 300) },
          uLight2: { value: new THREE.Vector3(-600, 500, 400) },
          uL1: { value: GLASS.LIGHT_MAIN },
          uL2: { value: GLASS.LIGHT_FILL },
          uKikuOn: { value: 1 },
          uStars: { value: Array.from({ length: GLASS.STAR_MAX }, () => new THREE.Vector3()) },
          uOpacity: { value: 1 }
        }
      });
      const pane = new THREE.Mesh(plane, paneMat);
      pane.renderOrder = 2;
      pane.frustumCulled = false;
      pane.layers.set(1 + i);

      group.add(shadow, pane);
      this.scene.add(group);
      this.panes.push({ group, shadow, pane, shadowMat, paneMat, kikuSeed: [0.18, 0.72, 0.4, 0.86, 0.5][i % 5] });
    }

    this.targets = [];
  }

  makeTargets(w, h) {
    this.targets.forEach((t) => t.dispose());
    const opts = {
      type: this.floatOk ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping
    };
    this.targets = [new THREE.WebGLRenderTarget(w, h, opts), new THREE.WebGLRenderTarget(w, h, opts)];
  }

  setSize(cssW, cssH, dpr) {
    this.dpr = Math.min(dpr || 1, 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(cssW, cssH, false);
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.size.copy(buf);
    this.makeTargets(buf.x, buf.y);
    for (const m of [this.skyMat, this.finalMat]) {
      m.uniforms.uRes.value.copy(buf);
      m.uniforms.uDpr.value = this.dpr;
    }
    for (const p of this.panes) {
      p.paneMat.uniforms.uRes.value.copy(buf);
      p.paneMat.uniforms.uDpr.value = this.dpr;
    }
  }

  // Where the stage sits in the viewport, so the sky drawn here matches the page.
  setViewport(viewW, viewH, left, top) {
    for (const m of [this.skyMat, this.finalMat]) {
      m.uniforms.uView.value.set(viewW, viewH);
      m.uniforms.uOrigin.value.set(left, top);
    }
  }

  // Size of one pane (px) and the parts that depend on it.
  // opts.bandRatio: share of the width for the basket weave; opts.kiku: false = no large star.
  setPaneSize(i, w, h, opts = {}) {
    const p = this.panes[i];
    const band = Math.round(w * (opts.bandRatio ?? GLASS.BAND_RATIO));
    p.paneMat.uniforms.uKikuOn.value = opts.kiku === false ? 0 : 1;
    p.pane.scale.set(w, h, 1);
    const sw = w + GLASS.SHADOW_BLUR * 2;
    const sh = h + GLASS.SHADOW_BLUR * 2;
    p.shadow.scale.set(sw, sh, 1);
    p.shadowMat.uniforms.uQuad.value.set(sw, sh);
    p.shadowMat.uniforms.uHalf.value.set(w / 2, h / 2);
    const u = p.paneMat.uniforms;
    u.uSize.value.set(w, h);
    u.uBand.value = band;
    // the star stays inside the band: between the rim groove and the border grooves
    const left = GLASS.RING_INSET + GLASS.RING_WIDTH / 2 + 2;
    const right = band - GLASS.DIVIDER_GAP / 2 - GLASS.DIVIDER_WIDTH / 2 - 2;
    const r = Math.max(12, Math.min(band * GLASS.KIKU_RADIUS_RATIO, (right - left) / 2 - 3, h / 2 - left - 3));
    u.uKikuR.value = r;
    const s = p.kikuSeed;
    const roomX = Math.max(0, (right - left) / 2 - r);
    const lo = left + r;
    const hi = Math.max(lo, h - left - r);
    const cx = (left + right) / 2 + roomX * (s - 0.5) * 1.6;
    u.uKiku.value.set(cx, lo + (hi - lo) * s);
    const endX = band + GLASS.DIVIDER_GAP / 2 + GLASS.DIVIDER_WIDTH / 2 + GLASS.KIKU_INTO_TEXT;
    u.uKikuReach.value = Math.max(1, (endX - cx) / r);
    u.uShift.value = s * GLASS.KAGOME_SPACING * 3.1;
    return band;
  }

  setPaneTransform(i, position, rotationY) {
    const g = this.panes[i].group;
    g.position.copy(position);
    g.rotation.set(0, rotationY, 0);
  }

  setFade(i, v) {
    this.panes[i].paneMat.uniforms.uFade.value = v;
  }

  // 0..1; the pane and its shadow fade together
  setOpacity(i, v) {
    const p = this.panes[i];
    p.paneMat.uniforms.uOpacity.value = v;
    p.shadowMat.uniforms.uAlpha.value = GLASS.SHADOW_ALPHA * v;
  }

  // stars: [{ x, y, amount }] in pane px from the bottom-left; the rest are cleared
  setStars(i, stars) {
    const arr = this.panes[i].paneMat.uniforms.uStars.value;
    for (let k = 0; k < arr.length; k++) {
      const s = stars[k];
      if (s) arr[k].set(s.x, s.y, s.amount);
      else arr[k].set(0, 0, 0);
    }
  }

  // main: the light that follows the pointer, relative to the stage centre.
  // The room seen in the cuts turns and slides with it.
  setLights(main, fill) {
    const rot = main.x * GLASS.ENV_SPIN + main.y * GLASS.ENV_SPIN * 0.6;
    for (const p of this.panes) {
      const u = p.paneMat.uniforms;
      u.uLight1.value.copy(main);
      u.uLight2.value.copy(fill);
      u.uEnvRot.value = rot;
      u.uEnvShift.value.set(main.x * GLASS.ENV_SHIFT, main.y * GLASS.ENV_SHIFT);
    }
  }

  setVisible(i, v) {
    this.panes[i].group.visible = v;
  }

  render(camera) {
    const r = this.renderer;
    const keepMask = camera.layers.mask;
    this.scene.updateMatrixWorld();
    let [read, write] = this.targets;

    camera.layers.set(LAYER_SKY);
    r.setRenderTarget(read);
    r.render(this.scene, camera);

    // back to front
    const order = this.panes.map((p, i) => i).filter((i) => this.panes[i].group.visible).sort((a, b) => this.panes[a].group.position.z - this.panes[b].group.position.z);
    for (const i of order) {
      this.copyMat.uniforms.uSrc.value = read.texture;
      this.panes[i].paneMat.uniforms.uBg.value = read.texture;
      camera.layers.set(1 + i);
      r.setRenderTarget(write);
      r.render(this.scene, camera);
      [read, write] = [write, read];
    }

    this.finalMat.uniforms.uSrc.value = read.texture;
    camera.layers.set(LAYER_FINAL);
    r.setRenderTarget(null);
    r.clear();
    r.render(this.scene, camera);

    camera.layers.mask = keepMask;
  }

  dispose() {
    this.targets.forEach((t) => t.dispose());
    this.renderer.dispose();
  }
}
