// ============================================================
// DAISY SAVES THE DAY - palette, constants and tiny draw utils
// Everything is drawn in a chunky internal resolution and
// upscaled with pixelated filtering for a true 8-bit look.
// ============================================================
'use strict';

const VW = 480; // internal width
const VH = 270; // internal height

// Scene layout (vertical bands, back to front)
const LAYOUT = {
  horizonY: 132,   // where sky meets distant land
  houseBaseY: 198, // house / fence sit on this line
  lawnTopY: 198,
  groundY: 230,    // Daisy's feet (on the lawn)
  walkY: 244,      // pedestrians' feet (sidewalk)
  streetTopY: 246,
  roadBaseY: 270,
};

const PAL = {
  // --- sky & sun ---
  skyTop: '#4f9fe0',
  skyMid: '#82c4f0',
  skyLow: '#bfe4fa',
  skyHorizon: '#ffe9bd',
  sunCore: '#fff6c9',
  sunMid: '#ffe163',
  sunRay: '#ffd23e',
  cloud: '#ffffff',
  cloudShade: '#d8e9f7',
  bird: '#4a4458',

  // --- distant land ---
  haze: '#ffedc4',
  treeLine: '#4e9b57',
  treeLineDark: '#3c7f47',
  neighborWall: '#f4c98e',
  neighborRoof: '#c96a4a',

  // --- road & sidewalk ---
  asphalt: '#6d6675',
  asphaltDark: '#5b5563',
  line: '#f7ecc9',
  concrete: '#e9ddc6',
  concreteShade: '#cdbfa6',
  crack: '#b7a88e',
  curb: '#d9cbb2',

  // --- lawn ---
  grass: '#63c153',
  grassDark: '#48a343',
  grassLite: '#8fe063',
  soil: '#a8703f',

  // --- house ---
  wall: '#ffe2ae',
  wallShade: '#ecc489',
  trim: '#fff6e6',
  roof: '#e0603c',
  roofDark: '#b24327',
  roofLite: '#ff8a5f',
  door: '#4d78dd',
  doorDark: '#3a5cb0',
  knob: '#ffd23e',
  windowGlow: '#ffe27a',
  shutter: '#2f8f83',
  chimney: '#b3573f',
  chimneyDark: '#8f4130',
  smoke: '#f4efe6',
  porch: '#c98d5b',
  porchShade: '#a86e42',

  // --- fence & props ---
  fence: '#fdf4dd',
  fenceShade: '#dccfae',
  wood: '#b98046',
  woodDark: '#96612f',
  metal: '#8d97a8',
  metalDark: '#6d7686',
  hydrant: '#e23b3b',
  hydrantDark: '#b22c2c',
  water: '#7fd4ef',

  // --- Daisy (modeled on the real girl: cream fluff + red sweater) ---
  fur: '#fffaf0',
  furShade: '#eadfc8',
  furDeep: '#d9c9ab',
  sweater: '#d84343',
  sweaterDark: '#b23232',
  sweaterLite: '#ef6a5a',
  sweaterPattern: '#f7e6c9',
  nose: '#2e2019',
  eye: '#241a14',
  tongue: '#f28ba0',

  // --- butterflies (frost wisps in the snowy level) ---
  butterflyDark: '#3a2c22',
  butterflyColors: ['#ff9d2e', '#4fb6ff', '#ffe14f', '#ff7fa8', '#b78bff'],
  frostColors: ['#bfe4fa', '#8fd0ff', '#e6f4ff', '#6fb9ef', '#c9b8ff'],

  // --- snow ---
  snow: '#f2f7ff',
  snowShade: '#d7e4f2',
  snowDeep: '#b9cce4',
  snowCover: '#eaf2fc', // large snow surfaces read bluer than focal caps

  // --- misc ---
  treat: '#e8b264',
  treatDark: '#c98d43',
  heart: '#e8506e',
  ink: '#2e2433',
  paper: '#fff6e6',
};

// Winter (snowy level) scene-color overrides; any key not listed falls
// back to the sunny palette entry. World.C() does the lookup.
const WINTER_MAP = {
  skyTop: '#4180c6', skyMid: '#7ab7e7', skyLow: '#a9d0ef', skyHorizon: '#d9e8f6',
  sunCore: '#fff9e2', sunMid: '#ffedb0', sunRay: '#ffe08a',
  haze: '#dce9f5',
  treeLine: '#3c6e4c', treeLineDark: '#2d5639', // evergreens
  grass: '#e3ecf8', grassDark: '#c2d4ea', grassLite: '#f4f9ff',
  concrete: '#d3deeb', concreteShade: '#b4c3d6', crack: '#a2b3ca', curb: '#c6d5e4',
  asphalt: '#737d92', asphaltDark: '#5c6579', // icy road anchors the scene under all that snow
  water: '#bcdcf0', // frozen bowl
};

// ---------- tiny drawing helpers (all integer-snapped) ----------
// px() is transform-aware: entity draws run inside ctx.translate/scale with
// fractional factors (Daisy 0.8x, peds 1.25x), and fillRect under those
// transforms anti-aliases — smearing blend-color fringe along every sprite
// edge that the pixelated upscale then blows into visible blocks. So when a
// scaled/translated transform is active we map the rect through the matrix
// and snap it to whole device pixels. Identity contexts (pre-rendered scene,
// HUD) take the classic fast path, unchanged.
function px(ctx, x, y, w, h, c) {
  const m = ctx.getTransform();
  if (!m.b && !m.c && m.a === 1 && m.d === 1) {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    return;
  }
  const ax = m.a * x + m.c * y + m.e, bx = m.a * (x + w) + m.c * (y + h) + m.e;
  const ay = m.b * x + m.d * y + m.f, by = m.b * (x + w) + m.d * (y + h) + m.f;
  const x0 = Math.round(Math.min(ax, bx)), x1 = Math.round(Math.max(ax, bx));
  const y0 = Math.round(Math.min(ay, by)), y1 = Math.round(Math.max(ay, by));
  ctx.fillStyle = c;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
  ctx.restore();
}

// Filled pixel ellipse built from row spans (crisp, no AA).
function blob(ctx, cx, cy, rx, ry, c) {
  cx = Math.round(cx); cy = Math.round(cy);
  rx = Math.max(1, Math.round(rx)); ry = Math.max(1, Math.round(ry));
  for (let dy = -ry; dy <= ry; dy++) {
    const t = 1 - (dy * dy) / (ry * ry);
    if (t < 0) continue;
    const hw = Math.round(rx * Math.sqrt(t));
    px(ctx, cx - hw, cy + dy, hw * 2 + 1, 1, c);
  }
}

function plot(ctx, x, y, c) { px(ctx, x, y, 1, 1, c); }

function linePix(ctx, x0, y0, x1, y1, c) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    plot(ctx, x0, y0, c);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

// Pixel-circle outline (used for bark rings).
function ringPix(ctx, cx, cy, r, c) {
  const steps = Math.max(8, Math.round(r * 6));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    plot(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, c);
  }
}

// String-array sprite: pal maps char -> color, '.' is transparent.
function drawMap(ctx, map, x, y, pal, s = 1) {
  for (let ry = 0; ry < map.length; ry++) {
    const row = map[ry];
    for (let cx = 0; cx < row.length; cx++) {
      const c = pal[row[cx]];
      if (c) px(ctx, x + cx * s, y + ry * s, s, s, c);
    }
  }
}

// ---------- math ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }

// Blend two '#rrggbb' colors — used for the smooth retro sky ramp.
function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (sh) => Math.round(((pa >> sh) & 255) + (((pb >> sh) & 255) - ((pa >> sh) & 255)) * t);
  const v = (1 << 24) + (ch(16) << 16) + (ch(8) << 8) + ch(0);
  return '#' + v.toString(16).slice(1);
}