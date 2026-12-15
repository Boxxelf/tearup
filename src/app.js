import { ACCENT, INK, WHITE, clamp, draw, grain, lerp, paperDataUrl, resample, seeded, spline, tracePts } from './ink.js';
import {
  COOKIE_OUTLINE, DOODLES, arrow, bowl, burstStar, cookie, crumb, doodle, eyeIcon, flagIcon, handIcon, packet, stamp, sticker,
} from './doodles.js';
import { beginGrab, createSheet, moveGrab, releaseGrab, splitAndFling, step, stress, topology, translateSheet } from './cloth.js';
import { SheetRenderer } from './sheetRenderer.js';
import { bakeFortune, drawFortune, friendlyError, jarStats, reportFortune } from './api.js';

// ---------- setup ----------

const baseCanvas = document.getElementById('base');
const fxCanvas = document.getElementById('fx');
const sheetCanvas = document.getElementById('sheet');
const base = baseCanvas.getContext('2d');
const fx = fxCanvas.getContext('2d');
let renderer = null;
try { renderer = new SheetRenderer(sheetCanvas); } catch (e) { console.warn(e.message); }

const $ = (id) => document.getElementById(id);
const ui = {
  logo: $('logo'),
  hand: $('hand-btn'),
  turn: $('turn-btn'),
  flag: $('flag-btn'),
  write: $('write'),
  note: $('write-note'),
  msg: $('msg'),
  count: $('count'),
  picker: $('picker'),
  mic: $('mic-btn'),
  bake: $('bake-btn'),
  error: $('write-error'),
  toast: $('toast'),
};

document.body.style.backgroundImage = `url(${paperDataUrl()})`;

const S = {
  stage: 'home',
  at: 0,
  t: 0,
  W: 0,
  H: 0,
  dpr: 1,
  boil: 0,
  stats: null,
  fortune: null,
  owes: localStorage.getItem('tearup.owes') === '1',
  pointer: null,
  dragging: false,
  hand: null,
  handOn: false,
  crumbs: [],
  stars: [],
  // stage data
  draw: null,
  wrap: null,
  cook: null,
  slip: null,
  write: { doodle: 'winner' },
  bakeAnim: null,
  bowlKick: 0,
  reported: false,
};

const OWES_KEY = 'tearup.owes';
function setOwes(v) {
  S.owes = v;
  localStorage.setItem(OWES_KEY, v ? '1' : '0');
}

function go(stage) {
  S.stage = stage;
  S.at = S.t;
  ui.logo.hidden = stage === 'home';
  ui.turn.hidden = true;
  ui.flag.hidden = true;
  ui.write.hidden = stage !== 'write';
}

const since = () => S.t - S.at;
const ease = {
  out: (x) => 1 - (1 - clamp(x, 0, 1)) ** 3,
  inOut: (x) => { const t = clamp(x, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; },
  back: (x) => { const t = clamp(x, 0, 1); const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
};

// ---------- layout ----------

function layout() {
  const { W, H } = S;
  const small = Math.min(W, H);
  return {
    cx: W / 2,
    cy: H * 0.47,
    bowl: { x: W / 2, y: H * 0.52, size: Math.min(W * 0.78, H * 0.46, 420) },
    pw: Math.min(W * 0.88, 560),
    cookieBig: Math.min(W * 0.72, H * 0.38, 380),
    slipW: Math.min(W * 0.9, 560),
    doodle: Math.min(W * 0.34, H * 0.2, 170),
    title: clamp(small * 0.15, 46, 84),
  };
}

function resize() {
  const oldW = S.W;
  S.W = window.innerWidth;
  S.H = window.innerHeight;
  S.dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const c of [baseCanvas, fxCanvas]) {
    c.width = Math.round(S.W * S.dpr);
    c.height = Math.round(S.H * S.dpr);
  }
  if (renderer) renderer.resize(S.W, S.H, S.dpr);
  if (S.stage === 'wrapper' && S.wrap) {
    if (oldW === S.W) {
      const L = layout();
      const ny = L.cy - S.wrap.ph / 2;
      translateSheet(S.wrap.sheet, 0, ny - S.wrap.py);
      S.wrap.py = ny;
    } else {
      startWrapper(S.fortune.tier);
    }
  }
}

// ---------- particles ----------

function spawnCrumbs(x, y, n, spread = 1) {
  for (let i = 0; i < n; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const v = (2 + Math.random() * 5) * spread;
    S.crumbs.push({
      x, y, vx: Math.cos(a) * v * 0.55, vy: Math.sin(a) * v - 3, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      size: 3 + Math.random() * 5, seed: Math.random() * 1000, color: Math.random() < 0.3 ? ACCENT.cookieDeep : ACCENT.cookie, rest: false,
    });
  }
  if (S.crumbs.length > 140) S.crumbs.splice(0, S.crumbs.length - 140);
}

function spawnStars(x, y, n, palette, power = 1) {
  for (let i = 0; i < n; i += 1) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.6;
    const v = (5 + Math.random() * 9) * power;
    S.stars.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.2,
      size: 8 + Math.random() * 14, fill: palette[Math.floor(Math.random() * palette.length)], face: Math.random() < 0.4,
      seed: Math.random() * 1000, alpha: 1, life: 1.6 + Math.random() * 0.8, born: S.t,
    });
  }
}

function updateParticles(dt) {
  const k = dt * 60;
  const floor = S.H * 0.92;
  for (const c of S.crumbs) {
    if (c.rest) continue;
    c.vy += 0.45 * k;
    c.x += c.vx * k;
    c.y += c.vy * k;
    c.rot += c.vr * k;
    if (c.y > floor - c.size) {
      c.y = floor - c.size;
      c.vy *= -0.35;
      c.vx *= 0.6;
      c.vr *= 0.5;
      if (Math.abs(c.vy) < 1) c.rest = true;
    }
  }
  for (const s of S.stars) {
    s.vy += 0.28 * k;
    s.vx *= 0.985;
    s.x += s.vx * k;
    s.y += s.vy * k;
    s.rot += s.vr * k;
    const age = (S.t - s.born) / s.life;
    s.alpha = clamp(1.4 - age * 1.4, 0, 1);
  }
  S.stars = S.stars.filter((s) => s.alpha > 0 && s.y < S.H + 60);
}

function vibrate(ms) {
  if (navigator.vibrate) {
    try { navigator.vibrate(ms); } catch { /* ignore */ }
  }
}

// ---------- text helpers ----------

function font(px) { return `${Math.round(px)}px "Gochi Hand", "Comic Sans MS", cursive`; }

function handText(ctx, text, x, y, px, o = {}) {
  ctx.save();
  ctx.font = font(px);
  ctx.fillStyle = o.color || INK;
  ctx.textBaseline = 'middle';
  const widths = [...text].map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0);
  let cx = o.align === 'left' ? x : x - total / 2;
  const r = seeded((o.seed || 1) + S.boil * 0.37);
  [...text].forEach((ch, i) => {
    ctx.save();
    ctx.translate(cx + widths[i] / 2, y + (r() - 0.5) * px * 0.05);
    ctx.rotate((r() - 0.5) * 0.08 + (o.rot || 0));
    ctx.fillText(ch, -widths[i] / 2, 0);
    ctx.restore();
    cx += widths[i];
  });
  ctx.restore();
  return total;
}

function wrapLines(ctx, text, maxW, px) {
  ctx.save();
  ctx.font = font(px);
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  ctx.restore();
  return lines;
}

function hint(ctx, text, x, y, alpha, arrowFrom, arrowTo) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  handText(ctx, text, x, y, 26, { seed: 9, rot: -0.04 });
  if (arrowFrom) arrow(ctx, arrowFrom, arrowTo, S.boil, 61);
  ctx.restore();
}

function luckyNumbers(id) {
  const r = seeded(Math.abs(id) * 7.77 + Math.floor(Date.now() / 86400000));
  const set = new Set();
  while (set.size < 5) set.add(1 + Math.floor(r() * 49));
  return [...set].sort((a, b) => a - b).map((n) => String(n).padStart(2, '0')).join('   ');
}

// ---------- home ----------

function drawHome(ctx) {
  const L = layout();
  const kick = Math.max(0, S.bowlKick - S.t);
  const shake = S.stage === 'drawing' ? 1 : kick * 2;
  const bob = Math.sin(S.t * 2.1) * 4;
  const sx = shake ? Math.sin(S.t * 48) * 5 * shake : 0;
  const size = L.bowl.size * (1 + Math.sin(S.t * 30) * 0.015 * shake);
  if (S.stage === 'home' || S.stage === 'drawing') {
    const titleY = Math.max(L.title * 0.9 + 18, L.bowl.y - L.bowl.size * 0.78);
    handText(ctx, 'tear up', S.W / 2, titleY, L.title, { seed: 3, rot: -0.03 });
    draw(ctx, [[S.W / 2 - L.title * 1.3, titleY + L.title * 0.55], [S.W / 2, titleY + L.title * 0.5], [S.W / 2 + L.title * 1.3, titleY + L.title * 0.58]], { width: 3, seed: 5, boil: S.boil });
  }
  bowl(ctx, L.bowl.x + sx, L.bowl.y + bob, size, { boil: S.boil, shake, seed: 3 });
  if (S.stage !== 'home') return;
  const statsY = L.bowl.y + L.bowl.size * 0.62;
  if (S.stats) {
    handText(ctx, `${S.stats.total} fortunes in the bowl`, S.W / 2, statsY, 21, { seed: 11 });
    if (S.stats.mine > 0) {
      const text = `yours were read ${S.stats.mine_reads} ${S.stats.mine_reads === 1 ? 'time' : 'times'}`;
      const w = handText(ctx, text, S.W / 2 + 14, statsY + 30, 20, { seed: 12 });
      eyeIcon(ctx, S.W / 2 - w / 2 - 8, statsY + 30, 26, S.boil);
    }
  }
  const a = clamp((since() - 1.2) * 1.5, 0, 1) * (0.55 + Math.sin(S.t * 3) * 0.25);
  const hx = L.bowl.x + L.bowl.size * 0.52;
  const hy = L.bowl.y - L.bowl.size * 0.5;
  hint(ctx, 'tap', Math.min(S.W - 34, hx + 22), hy - 30, a, [Math.min(S.W - 40, hx + 10), hy - 12], [L.bowl.x + L.bowl.size * 0.3, L.bowl.y - L.bowl.size * 0.2]);
}

async function tapBowl() {
  if (S.owes) {
    openWrite(true);
    return;
  }
  go('drawing');
  vibrate(10);
  const started = S.t;
  const fortune = await drawFortune();
  const wait = Math.max(0, 0.7 - (S.t - started));
  setTimeout(() => {
    S.fortune = fortune;
    S.reported = false;
    setOwes(true);
    S.draw = { from: { x: layout().bowl.x, y: layout().bowl.y - layout().bowl.size * 0.3 }, at: S.t };
    go('fly');
  }, wait * 1000);
}

// ---------- packet flight + wrapper tear ----------

function packetCanvas(pw, ph, tier) {
  const c = document.createElement('canvas');
  c.width = Math.round(pw * S.dpr);
  c.height = Math.round(ph * S.dpr);
  const g = c.getContext('2d');
  g.scale(S.dpr, S.dpr);
  packet(g, pw, ph, { boil: S.boil, tier });
  grain(g, pw, ph, 0.22);
  return c;
}

function drawFly(ctx) {
  const L = layout();
  const p = ease.out((S.t - S.draw.at) / 0.75);
  const pw = L.pw;
  const ph = pw * 0.46;
  const x = lerp(S.draw.from.x, L.cx, p);
  const y = lerp(S.draw.from.y, L.cy, p) - Math.sin(p * Math.PI) * S.H * 0.12;
  const s = lerp(0.3, 1, ease.back((S.t - S.draw.at) / 0.75));
  if (!S.draw.tex || S.draw.texBoil !== S.boil) {
    S.draw.tex = packetCanvas(pw, ph, S.fortune.tier);
    S.draw.texBoil = S.boil;
  }
  const fade = clamp(1 - (S.t - S.draw.at) * 2.5, 0, 1);
  if (fade > 0) {
    ctx.save();
    ctx.globalAlpha = fade;
    drawHome(ctx);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((1 - p) * -0.6 + Math.sin(S.t * 3) * 0.02);
  ctx.scale(s, s);
  ctx.drawImage(S.draw.tex, -pw / 2, -ph / 2, pw, ph);
  ctx.restore();
  if (S.t - S.draw.at > 0.8) startWrapper(S.fortune.tier);
}

function startWrapper(tier) {
  const L = layout();
  const pw = L.pw;
  const ph = pw * 0.46;
  const px = L.cx - pw / 2;
  const py = L.cy - ph / 2;
  const cell = clamp(pw / 46, 7, 11);
  const sheet = createSheet({ x: px, y: py, width: pw, height: ph, columns: Math.round(pw / cell), rows: Math.round(ph / cell), irregularity: 0.35 });
  S.wrap = { sheet, pw, ph, px, py, tier, texBoil: -1, path: [], tearing: false, flying: null, lastBreak: 0, started: false };
  go('wrapper');
}

function wrapperPointerDown(p) {
  const w = S.wrap;
  if (!w || w.flying) return;
  const inside = p.x > w.px - 24 && p.x < w.px + w.pw + 24 && p.y > w.py - 24 && p.y < w.py + w.ph + 24;
  if (!inside) return;
  w.tearing = true;
  w.started = true;
  w.prev = p;
  w.path = [p];
  w.dragLen = 0;
  w.brokenAtDown = w.sheet.brokenCount;
  beginGrab(w.sheet, p, clamp(w.pw * 0.07, 22, 36));
}

function wrapperPointerMove(p) {
  const w = S.wrap;
  if (!w || !w.tearing || w.flying) return;
  moveGrab(w.sheet, p);
  const d = Math.hypot(p.x - w.prev.x, p.y - w.prev.y);
  if (d < 3) return;
  const broken = stress(w.sheet, w.prev, p, clamp(w.pw * 0.04, 13, 22), 1.15);
  w.segment = { from: w.prev, to: p };
  w.prev = p;
  w.path.push(p);
  w.dragLen += d;
  const tornNow = w.sheet.brokenCount - w.brokenAtDown;
  if (w.dragLen > w.pw * 0.62 && tornNow > 10) finishWrapper();
  if (broken > 0 && S.t - w.lastBreak > 0.07) {
    w.lastBreak = S.t;
    vibrate(6);
  }
}

function wrapperPointerUp() {
  const w = S.wrap;
  if (!w || !w.tearing) return;
  w.tearing = false;
  w.segment = null;
  releaseGrab(w.sheet);
  const tornNow = w.sheet.brokenCount - w.brokenAtDown;
  if (w.tornRatio > 0.03 || (tornNow > 6 && w.dragLen > w.pw * 0.3)) finishWrapper();
}

function finishWrapper() {
  const w = S.wrap;
  if (w.flying) return;
  let a = w.path[0];
  let b = w.path[w.path.length - 1];
  if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 20) {
    a = { x: w.px + w.pw / 2, y: w.py };
    b = { x: w.px + w.pw / 2, y: w.py + w.ph };
  }
  splitAndFling(w.sheet, a, b, clamp(w.pw * 0.022, 6, 11));
  for (const p of w.sheet.particles) p.pinned = false;
  w.flying = S.t;
  vibrate([12, 30, 12]);
  spawnStars(S.W / 2, layout().cy, w.tier === 'common' ? 5 : 14, w.tier === 'golden' ? [ACCENT.gold, ACCENT.yellow, WHITE] : w.tier === 'fresh' ? [ACCENT.red, ACCENT.pink, WHITE] : [WHITE], 0.8);
}

function updateWrapper() {
  const w = S.wrap;
  if (!w) return;
  if (w.flying) {
    step(w.sheet, { free: true, gravity: 0.55, damping: 0.99, iterations: 2, tearRatio: 99 });
  } else {
    step(w.sheet, {
      damping: w.tearing ? 0.97 : 0.9,
      gravity: 0,
      iterations: 3,
      tearRatio: w.tearing ? 1.75 : 99,
      grabStrength: 0.5,
      tearSegment: w.segment,
      tearRadius: clamp(w.pw * 0.04, 12, 20),
      pinDrift: w.tearing ? 0 : 0.06,
    });
  }
  const topo = topology(w.sheet);
  w.topo = topo;
  w.tornRatio = topo.tornRatio;
  if (!w.flying && w.tornRatio > 0.12) finishWrapper();
}

function drawWrapperUnder(ctx) {
  const w = S.wrap;
  const L = layout();
  const cs = w.ph * 1.05;
  cookie(ctx, L.cx, L.cy + (w.py + w.ph / 2 - L.cy), cs, { boil: S.boil, face: 'sleep', golden: w.tier === 'golden', slipTip: true });
}

function drawWrapperSheet() {
  const w = S.wrap;
  if (!renderer || !w || !w.topo) return;
  if (w.texBoil !== S.boil) {
    renderer.upload(packetCanvas(w.pw, w.ph, w.tier));
    w.texBoil = S.boil;
  }
  const alpha = w.flying ? clamp(1 - (S.t - w.flying - 0.5) * 2, 0, 1) : 1;
  renderer.render(w.sheet, w.topo.tris, alpha);
}

function drawWrapperFx(ctx) {
  const w = S.wrap;
  if (!w || !w.topo) return;
  const alpha = w.flying ? clamp(1 - (S.t - w.flying - 0.5) * 2, 0, 1) : 1;
  const P = w.sheet.particles;
  const e = w.topo.edges;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = w.tier === 'fresh' ? WHITE : INK;
  ctx.lineWidth = clamp(w.pw * 0.006, 1.8, 2.8);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < e.length; i += 2) {
    const a = P[e[i]];
    const b = P[e[i + 1]];
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();
  ctx.restore();
  if (!w.started) {
    const a = clamp((since() - 0.4) * 2, 0, 1) * (0.6 + Math.sin(S.t * 3) * 0.3);
    const y = w.py + w.ph + 44;
    hint(ctx, 'tear', S.W / 2, y + 40, a, [w.px + w.pw * 0.3, y - 6], [w.px + w.pw * 0.7, y - 12]);
  }
  if (w.flying && S.t - w.flying > 1.05) startCookie();
}

// ---------- cookie snap ----------

const COOKIE_DENSE = resample(spline(COOKIE_OUTLINE, true, 8), true, 1.2).map(([x, y]) => [50 + (x - 50) * 1.05, 50 + (y - 50) * 1.05]);

function startCookie() {
  S.wrap = null;
  if (renderer) renderer.clear();
  S.cook = { from: layout().pw * 0.46 * 1.05, path: [], cracking: false, split: null, heal: 0, tex: null, texBoil: -1 };
  go('cookie');
}

function cookieSize() {
  const c = S.cook;
  return lerp(c.from, layout().cookieBig, ease.back(since() / 0.6));
}

function toLocal(p, size, cx, cy) { return [50 + ((p.x - cx) / size) * 100, 50 + ((p.y - cy) / size) * 100]; }
function toScreen(q, size, cx, cy) { return [cx + ((q[0] - 50) / 100) * size, cy + ((q[1] - 50) / 100) * size]; }

function insidePoly(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function cookieTexture(size) {
  const c = S.cook;
  const face = c.split ? 'worried' : c.cracking ? 'worried' : 'sleep';
  const key = `${S.boil}${face}${Math.round(size)}`;
  if (c.tex && c.texKey === key) return c.tex;
  const box = size * 1.3;
  const cv = c.tex || document.createElement('canvas');
  cv.width = Math.round(box * S.dpr);
  cv.height = Math.round(box * S.dpr);
  const g = cv.getContext('2d');
  g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
  g.clearRect(0, 0, box, box);
  cookie(g, box / 2, box / 2, size, { boil: S.boil, face, golden: S.fortune.tier === 'golden', slipTip: !c.split });
  c.tex = cv;
  c.texKey = key;
  return cv;
}

function cookiePointerDown(p) {
  const c = S.cook;
  if (!c || c.split) return;
  const L = layout();
  const size = cookieSize();
  const q = toLocal(p, size, L.cx, L.cy);
  if (q[0] < -15 || q[0] > 115 || q[1] < -10 || q[1] > 110) return;
  c.cracking = true;
  c.path = [q];
  c.heal = 0;
}

function crackLength(path) {
  let n = 0;
  for (let i = 1; i < path.length; i += 1) n += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return n;
}

function cookiePointerMove(p) {
  const c = S.cook;
  if (!c || !c.cracking || c.split) return;
  const L = layout();
  const size = cookieSize();
  const q = toLocal(p, size, L.cx, L.cy);
  const last = c.path[c.path.length - 1];
  if (Math.hypot(q[0] - last[0], q[1] - last[1]) < 2) return;
  c.path.push(q);
  if (Math.random() < 0.25 && insidePoly(q, COOKIE_DENSE)) spawnCrumbs(p.x, p.y, 1, 0.5);
  const inner = c.path.filter((pt) => insidePoly(pt, COOKIE_DENSE));
  const len = crackLength(inner);
  if (len > 55 && (!insidePoly(q, COOKIE_DENSE) || len > 85)) splitCookie();
}

function cookiePointerUp() {
  const c = S.cook;
  if (!c || !c.cracking || c.split) return;
  c.cracking = false;
  const inner = c.path.filter((pt) => insidePoly(pt, COOKIE_DENSE));
  if (crackLength(inner) > 32) splitCookie();
  else c.heal = S.t;
}

function splitCookie() {
  const c = S.cook;
  const inner = c.path.filter((pt) => insidePoly(pt, COOKIE_DENSE));
  let a = inner[0] || c.path[0];
  let b = inner[inner.length - 1] || c.path[c.path.length - 1];
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 8) { a = [52, 10]; b = [48, 90]; }
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  let len = Math.hypot(dx, dy);
  // A mostly horizontal snap reads badly on a crescent; bias toward a vertical-ish break.
  if (Math.abs(dy) < len * 0.35) {
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    a = [mid[0] + 6, 5];
    b = [mid[0] - 6, 95];
    dx = b[0] - a[0];
    dy = b[1] - a[1];
    len = Math.hypot(dx, dy);
  }
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const poly = COOKIE_DENSE;
  const n = poly.length;
  const hits = [];
  for (let i = 0; i < n; i += 1) {
    const p = poly[i];
    const q = poly[(i + 1) % n];
    const sp = (p[0] - a[0]) * nx + (p[1] - a[1]) * ny;
    const sq = (q[0] - a[0]) * nx + (q[1] - a[1]) * ny;
    if ((sp > 0) === (sq > 0)) continue;
    const t = sp / (sp - sq);
    const pt = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    hits.push({ i, pt, s: (pt[0] - a[0]) * ux + (pt[1] - a[1]) * uy });
  }
  hits.sort((h1, h2) => h1.s - h2.s);
  if (hits.length < 2) return;
  const entry = hits[0];
  const exit = hits[hits.length - 1];
  const r = seeded(S.t * 1000);
  const crack = [entry.pt];
  const K = 9;
  for (let k = 1; k < K; k += 1) {
    const s = lerp(entry.s, exit.s, k / K);
    let dev = 0;
    let best = Infinity;
    for (const pt of c.path) {
      const ps = (pt[0] - a[0]) * ux + (pt[1] - a[1]) * uy;
      if (Math.abs(ps - s) < best) {
        best = Math.abs(ps - s);
        dev = (pt[0] - a[0]) * nx + (pt[1] - a[1]) * ny;
      }
    }
    const off = clamp(dev, -10, 10) * 0.7 + (r() - 0.5) * 6;
    crack.push([a[0] + ux * s + nx * off, a[1] + uy * s + ny * off]);
  }
  crack.push(exit.pt);
  const walk = (from, to) => {
    const out = [];
    let j = (from + 1) % n;
    for (let guard = 0; guard < n; guard += 1) {
      out.push(poly[j]);
      if (j === to) break;
      j = (j + 1) % n;
    }
    return out;
  };
  const halfA = crack.concat(walk(exit.i, entry.i));
  const halfB = crack.slice().reverse().concat(walk(entry.i, exit.i));
  const halves = [halfA, halfB].map((pts) => {
    let mx = 0;
    let my = 0;
    for (const p of pts) { mx += p[0]; my += p[1]; }
    mx /= pts.length;
    my /= pts.length;
    const side = Math.sign((mx - a[0]) * nx + (my - a[1]) * ny) || 1;
    return { pts, side, dir: [nx * side, ny * side], rot: 0, x: 0, y: 0 };
  });
  c.split = { crack, halves, at: S.t };
  c.cracking = false;
  const L = layout();
  const size = layout().cookieBig;
  vibrate([20, 40, 20]);
  for (const pt of crack) {
    const sp = toScreen(pt, size, L.cx, L.cy);
    spawnCrumbs(sp[0], sp[1], 3, 1.1);
  }
  const tier = S.fortune.tier;
  spawnStars(L.cx, L.cy, tier === 'common' ? 6 : 16, tier === 'golden' ? [ACCENT.gold, ACCENT.yellow, WHITE] : tier === 'fresh' ? [ACCENT.red, ACCENT.pink, ACCENT.orange] : [WHITE, ACCENT.yellow], 1);
  S.slip = null;
}

function halfPose(h, tt, size, L) {
  const p = ease.back(tt / 0.7);
  const off = size * 0.34 * p;
  const settle = S.stage === 'reveal' || S.stage === 'write' ? ease.inOut((S.t - (S.slip ? S.slip.revealAt || S.t : S.t)) / 0.8) : 0;
  const margin = size * 0.3;
  const x = clamp(L.cx + h.dir[0] * off * (1 + settle * 0.35), margin, S.W - margin);
  const y = L.cy + h.dir[1] * off * 0.6 + size * 0.06 * p + settle * (S.H * 0.27);
  const rot = h.side * 0.35 * p * (h.dir[0] >= 0 ? 1 : -1);
  return { x, y, rot };
}

function drawCookie(ctx) {
  const c = S.cook;
  if (!c) return;
  const L = layout();
  const size = c.split ? L.cookieBig : cookieSize();
  const tex = cookieTexture(size);
  const box = size * 1.3;
  if (!c.split) {
    const crackLen = c.cracking ? crackLength(c.path) : 0;
    const tremble = clamp(crackLen / 60, 0, 1) * 3;
    const tx = (Math.random() - 0.5) * tremble;
    const ty = (Math.random() - 0.5) * tremble;
    ctx.drawImage(tex, L.cx - box / 2 + tx, L.cy - box / 2 + ty, box, box);
    const healA = c.heal ? clamp(1 - (S.t - c.heal) * 3, 0, 1) : 1;
    if (c.path.length > 1 && healA > 0) {
      ctx.save();
      ctx.globalAlpha = healA;
      const inner = c.path.filter((pt) => insidePoly(pt, COOKIE_DENSE));
      if (inner.length > 1) draw(ctx, inner.map((q) => toScreen(q, size, L.cx + tx, L.cy + ty)), { width: clamp(size * 0.012, 2, 3.2), seed: 77, boil: S.boil, smooth: false, amp: 2.2 });
      ctx.restore();
    }
    const a = clamp((since() - 0.7) * 2, 0, 1) * (c.path.length ? 0 : 0.6 + Math.sin(S.t * 3) * 0.3);
    hint(ctx, 'snap', L.cx, L.cy + size * 0.58, a, [L.cx + size * 0.08, L.cy - size * 0.42], [L.cx - size * 0.04, L.cy + size * 0.3]);
    return;
  }
  const tt = S.t - c.split.at;
  for (const h of c.split.halves) {
    const pose = halfPose(h, tt, size, L);
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.rot);
    const m = (q) => [((q[0] - 50) / 100) * size, ((q[1] - 50) / 100) * size];
    tracePts(ctx, h.pts.map(m), true);
    ctx.save();
    ctx.clip();
    ctx.drawImage(tex, -box / 2, -box / 2, box, box);
    ctx.restore();
    const edge = (h === c.split.halves[0] ? c.split.crack : c.split.crack.slice().reverse()).map(m);
    draw(ctx, edge, { width: clamp(size * 0.013, 2.2, 3.6), seed: 88, boil: S.boil, smooth: false, amp: 0.8 });
    ctx.restore();
  }
  if (tt > 0.75 && !S.slip) startSlip();
}

// ---------- slip ----------

function slipLayout(text, width) {
  const fs = clamp(width * 0.05, 20, 28);
  const lines = wrapLines(fx, text, width * 0.84, fs);
  const height = Math.max(fs * 3.2, lines.length * fs * 1.28 + fs * 2.4);
  return { fs, lines, height };
}

function startSlip() {
  const L = layout();
  const lay = slipLayout(S.fortune.body, L.slipW);
  S.slip = { ...lay, full: L.slipW, L: L.slipW * 0.16, target: null, pulling: false, done: false, at: S.t, revealAt: 0, startX: 0, startL: 0 };
  go('slip');
}

function slipRect() {
  const s = S.slip;
  const L = layout();
  if (S.stage === 'reveal' || S.stage === 'write' || S.stage === 'bake') {
    const p = ease.inOut((S.t - s.revealAt) / 0.7);
    const y = lerp(L.cy, S.H * 0.47, p);
    return { x: L.cx - s.full / 2, y: y - s.height / 2, w: s.full, h: s.height, rot: -0.025 * p, full: true };
  }
  const left = L.cx - s.full / 2;
  const pop = ease.back((S.t - s.at) / 0.5);
  return { x: left + (s.full - s.L) * 0.5, y: L.cy - s.height / 2 + (1 - pop) * 30, w: s.L, h: s.height, rot: 0, full: false };
}

function slipPointerDown(p) {
  const s = S.slip;
  if (!s || s.done) return;
  const r = slipRect();
  if (p.x < r.x - 50 || p.x > r.x + r.w + 50 || p.y < r.y - 60 || p.y > r.y + r.h + 60) return;
  s.pulling = true;
  s.startX = p.x;
  s.startY = p.y;
  s.startL = s.L;
}

function slipPointerMove(p) {
  const s = S.slip;
  if (!s || !s.pulling) return;
  const d = Math.abs(p.x - s.startX) * 2 + Math.abs(p.y - s.startY) * 0.6;
  s.L = clamp(s.startL + d, s.full * 0.16, s.full);
  if (s.L > s.full * 0.62) finishSlip();
}

function slipPointerUp() {
  const s = S.slip;
  if (!s || !s.pulling) return;
  s.pulling = false;
  if (s.L > s.full * 0.4) finishSlip();
}

function finishSlip() {
  const s = S.slip;
  if (s.done) return;
  s.pulling = false;
  s.done = true;
  s.doneAt = S.t;
  s.doneFrom = s.L;
}

function updateSlip() {
  const s = S.slip;
  if (!s) return;
  if (s.done && S.stage === 'slip') {
    const p = ease.out((S.t - s.doneAt) / 0.45);
    s.L = lerp(s.doneFrom, s.full, p);
    if (p >= 1) reveal();
  } else if (!s.pulling && !s.done && s.L > s.full * 0.16) {
    s.L = lerp(s.L, s.full * 0.16, 0.18);
  }
}

function reveal() {
  const s = S.slip;
  s.revealAt = S.t;
  go('reveal');
  const L = layout();
  const tier = S.fortune.tier;
  vibrate(15);
  spawnStars(L.cx, S.H * 0.4, tier === 'common' ? 10 : 26, tier === 'golden' ? [ACCENT.gold, ACCENT.yellow, WHITE] : tier === 'fresh' ? [ACCENT.red, ACCENT.pink, ACCENT.orange, WHITE] : [WHITE, ACCENT.yellow, ACCENT.blue], 1.2);
  setTimeout(() => {
    if (S.stage !== 'reveal') return;
    ui.turn.hidden = false;
    ui.flag.hidden = S.fortune.id < 0;
  }, 1300);
}

function drawSlipPaper(ctx, r, lay) {
  ctx.save();
  ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
  ctx.rotate(r.rot);
  const hw = r.w / 2;
  const hh = r.h / 2;
  const pts = [[-hw, -hh, 1], [hw, -hh, 1], [hw, hh, 1], [-hw, hh, 1]];
  draw(ctx, pts, { closed: true, fill: WHITE, width: 2.6, seed: 23, boil: S.boil, smooth: false, amp: 0.8 });
  ctx.save();
  ctx.beginPath();
  ctx.rect(-hw + 2, -hh + 2, r.w - 4, r.h - 4);
  ctx.clip();
  const center = 0;
  const lineH = lay.fs * 1.28;
  const top = -((lay.lines.length - 1) * lineH) / 2 - lay.fs * 0.4;
  lay.lines.forEach((line, i) => {
    handText(ctx, line, center, top + i * lineH, lay.fs, { seed: 100 + i });
  });
  handText(ctx, luckyNumbers(S.fortune.id), center, hh - lay.fs * 0.75, lay.fs * 0.62, { seed: 300, color: ACCENT.red });
  ctx.restore();
  if (!r.full) {
    // the curled roll at the right end
    draw(ctx, [[hw - 6, -hh - 3], [hw + 10, -hh + 2], [hw + 14, 0], [hw + 10, hh - 2], [hw - 6, hh + 3]], { width: 2.6, fill: WHITE, seed: 29, boil: S.boil });
    draw(ctx, [[hw + 2, -hh * 0.5], [hw + 7, 0], [hw + 2, hh * 0.5]], { width: 1.6, seed: 31, boil: S.boil });
  }
  if (r.full) {
    if (S.fortune.tier === 'golden') sticker(ctx, hw - 8, -hh + 4, lay.fs * 1.9, S.boil, ACCENT.gold);
    if (S.fortune.tier === 'fresh') stamp(ctx, hw - lay.fs * 1.3, -hh + 2, lay.fs * 2, S.boil);
  }
  ctx.restore();
}

function drawSlip(ctx) {
  const s = S.slip;
  if (!s) return;
  const r = slipRect();
  drawSlipPaper(ctx, r, s);
  if (S.stage === 'slip' && !s.done) {
    const a = clamp((S.t - s.at - 0.6) * 2, 0, 1) * (s.L > s.full * 0.2 ? 0 : 0.6 + Math.sin(S.t * 3) * 0.3);
    hint(ctx, 'pull', r.x + r.w + 70, r.y - 34, a, [r.x + r.w + 26, r.y + r.h / 2], [r.x + r.w + 96, r.y + r.h / 2 + 4]);
  }
  if (S.stage === 'reveal' || S.stage === 'write') {
    const L = layout();
    const pop = ease.back((S.t - s.revealAt - 0.25) / 0.55);
    if (pop > 0.01) {
      const ds = L.doodle * pop;
      const hop = Math.abs(Math.sin(S.t * 3.2)) * ds * 0.07;
      const squash = 1 + Math.sin(S.t * 6.4) * 0.03;
      doodle(ctx, S.fortune.doodle, L.cx, r.y - ds * 0.52 - hop, ds, { boil: S.boil, seed: 4, sx: squash, sy: 2 - squash });
    }
    const metaA = clamp((S.t - s.revealAt - 0.8) * 2, 0, 1);
    if (metaA > 0) {
      ctx.save();
      ctx.globalAlpha = metaA;
      const y = r.y + r.h + 30;
      const w = handText(ctx, `${S.fortune.reads}`, L.cx + 16, y, 22, { seed: 41 });
      eyeIcon(ctx, L.cx + 16 - w / 2 - 20, y, 28, S.boil);
      ctx.restore();
    }
  }
}

// ---------- write + bake ----------

function openWrite(fromHome) {
  ui.note.hidden = !fromHome;
  ui.error.textContent = '';
  go('write');
  S.write.from = fromHome ? 'home' : 'reveal';
  setTimeout(() => ui.msg.focus({ preventScroll: true }), 350);
}

function buildPicker() {
  ui.picker.innerHTML = '';
  for (const name of DOODLES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', name);
    b.setAttribute('aria-checked', String(name === S.write.doodle));
    const c = document.createElement('canvas');
    c.width = 120;
    c.height = 120;
    b.appendChild(c);
    b.addEventListener('click', () => {
      S.write.doodle = name;
      S.write.pickedAt = S.t;
      [...ui.picker.children].forEach((el) => el.setAttribute('aria-checked', String(el === b)));
    });
    ui.picker.appendChild(b);
  }
}

function drawPicker() {
  [...ui.picker.children].forEach((b, i) => {
    const c = b.firstChild;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 120, 120);
    const on = DOODLES[i] === S.write.doodle;
    doodle(g, DOODLES[i], 60, 62, on ? 96 : 88, { boil: on ? S.boil : 0, seed: i + 1 });
  });
}

function drawWrite(ctx) {
  const L = layout();
  const rect = ui.write.getBoundingClientRect();
  const space = rect.top - 70;
  const ds = clamp(space * 0.85, 60, L.doodle);
  const pop = ease.back((S.t - (S.write.pickedAt || S.at)) / 0.45);
  const y = Math.max(70 + ds / 2, rect.top - ds * 0.55 - 10);
  doodle(ctx, S.write.doodle, L.cx, y - Math.abs(Math.sin(S.t * 3)) * 4, ds * (0.85 + pop * 0.15), { boil: S.boil, seed: 4 });
}

async function bake() {
  const text = ui.msg.value.trim().replace(/\s+/g, ' ');
  if (text.length < 2) {
    shakeWrite('write a little something');
    return;
  }
  if (/(https?:\/\/|www\.)/i.test(text)) {
    shakeWrite('no links please');
    return;
  }
  ui.bake.disabled = true;
  ui.error.textContent = '';
  try {
    const res = await bakeFortune(text, S.write.doodle);
    ui.msg.value = '';
    updateCount();
    setOwes(false);
    if (S.stats) S.stats.total = res && res.total ? res.total : S.stats.total + 1;
    if (S.stats) S.stats.mine += 1;
    startBake(text, S.write.doodle);
  } catch (e) {
    shakeWrite(friendlyError(e.server ? e.message : ''));
  } finally {
    ui.bake.disabled = false;
  }
}

function shakeWrite(msg) {
  ui.error.textContent = msg;
  ui.write.classList.remove('shake');
  void ui.write.offsetWidth;
  ui.write.classList.add('shake');
}

function startBake(text, doodleName) {
  const L = layout();
  const lay = slipLayout(text, L.slipW);
  S.bakeAnim = { text, doodle: doodleName, lay, at: S.t };
  S.cook = null;
  S.slip = null;
  S.crumbs = [];
  go('bake');
  ui.logo.hidden = false;
}

function drawBake(ctx) {
  const b = S.bakeAnim;
  const L = layout();
  const t = S.t - b.at;
  const cy = L.cy;
  const full = L.slipW;
  if (t < 0.65) {
    // roll the slip up
    const p = ease.inOut(t / 0.6);
    const w = lerp(full, full * 0.14, p);
    const saved = S.fortune;
    S.fortune = { id: 0, body: b.text, tier: 'common' };
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.cx - full / 2 - 10, 0, w + 10, S.H);
    ctx.clip();
    drawSlipPaper(ctx, { x: L.cx - full / 2, y: cy - b.lay.height / 2, w: full, h: b.lay.height, rot: 0, full: true }, b.lay);
    ctx.restore();
    const ex = L.cx - full / 2 + w;
    const hh = b.lay.height / 2;
    draw(ctx, [[ex - 4, cy - hh - 3], [ex + 12, cy - hh + 2], [ex + 16, cy], [ex + 12, cy + hh - 2], [ex - 4, cy + hh + 3]], { width: 2.6, fill: WHITE, seed: 29, boil: S.boil });
    draw(ctx, [[ex + 4, cy - hh * 0.5], [ex + 9, cy], [ex + 4, cy + hh * 0.5]], { width: 1.6, seed: 31, boil: S.boil });
    S.fortune = saved;
    doodle(ctx, b.doodle, L.cx, cy - b.lay.height / 2 - L.doodle * 0.5, L.doodle * (1 - p), { boil: S.boil, seed: 4 });
  }
  const cs = L.cookieBig * 0.8;
  if (t > 0.5 && t < 1.45) {
    const p = ease.back((t - 0.5) / 0.4);
    cookie(ctx, L.cx, cy, cs * clamp(p, 0, 1.2), { boil: S.boil, face: 'happy', slipTip: true });
  }
  const pw = L.pw * 0.8;
  const ph = pw * 0.46;
  if (t > 0.95) {
    if (!b.tex || b.texBoil !== S.boil) {
      b.tex = packetCanvas(pw, ph, 'common');
      b.texBoil = S.boil;
    }
    let x = L.cx;
    let y;
    let s = 1;
    let rot = 0;
    if (t < 1.35) {
      y = lerp(-ph, cy, ease.out((t - 0.95) / 0.4));
    } else {
      const p = ease.inOut((t - 1.45) / 0.8);
      x = lerp(L.cx, L.bowl.x, p);
      y = lerp(cy, L.bowl.y - L.bowl.size * 0.3, p) - Math.sin(p * Math.PI) * S.H * 0.18;
      s = lerp(1, 0.32, p);
      rot = p * 0.8;
    }
    if (t < 2.25) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(s, s);
      ctx.drawImage(b.tex, -pw / 2, -ph / 2, pw, ph);
      ctx.restore();
    }
  }
  if (t > 1.3) {
    ctx.save();
    ctx.globalAlpha = clamp((t - 1.3) * 3, 0, 1);
    drawHome(ctx);
    ctx.restore();
  }
  if (t > 2.25 && !b.landed) {
    b.landed = true;
    S.bowlKick = S.t + 0.35;
    vibrate(12);
    spawnStars(L.bowl.x, L.bowl.y - L.bowl.size * 0.35, 8, [ACCENT.yellow, WHITE, ACCENT.pink], 0.7);
  }
  if (t > 2.6) {
    S.bakeAnim = null;
    S.fortune = null;
    go('home');
    jarStats().then((s) => { if (s) S.stats = s; });
  }
}

// ---------- icons in buttons ----------

function drawIcons() {
  const hc = ui.hand.firstElementChild;
  const g = hc.getContext('2d');
  g.clearRect(0, 0, 44, 44);
  handIcon(g, 22, 22, 36, S.boil, S.handOn);
  if (!ui.flag.hidden) {
    const fc = ui.flag.firstElementChild.getContext('2d');
    fc.clearRect(0, 0, 36, 36);
    flagIcon(fc, 18, 18, 30, S.boil, S.reported);
  }
  if (!ui.mic.hidden && S.stage === 'write') {
    const mc = ui.mic.firstElementChild.getContext('2d');
    mc.clearRect(0, 0, 44, 44);
    micIcon(mc, 22, 22, 36, S.boil, S.listening);
  }
}

function micIcon(ctx, x, y, size, boil, active) {
  const s = size / 100;
  const tf = (p) => [x + (p[0] - 50) * s, y + (p[1] - 50) * s];
  draw(ctx, [[38, 14], [62, 14], [64, 50], [50, 60], [36, 50]], { tf, closed: true, fill: active ? ACCENT.red : WHITE, width: 2.4, seed: 3, boil });
  draw(ctx, [[26, 44], [30, 62], [50, 70], [70, 62], [74, 44]], { tf, width: 2.4, seed: 4, boil });
  draw(ctx, [[50, 70], [50, 86]], { tf, width: 2.4, seed: 5, boil });
  draw(ctx, [[36, 88], [64, 88]], { tf, width: 2.4, seed: 6, boil });
}

// ---------- input ----------

function pointerDown(p) {
  S.pointer = p;
  S.dragging = true;
  const st = S.stage;
  if (st === 'home') {
    const L = layout();
    if (Math.hypot(p.x - L.bowl.x, p.y - L.bowl.y) < L.bowl.size * 0.6) tapBowl();
  } else if (st === 'wrapper') wrapperPointerDown(p);
  else if (st === 'cookie') cookiePointerDown(p);
  else if (st === 'slip') slipPointerDown(p);
}

function pointerMove(p) {
  S.pointer = p;
  if (!S.dragging) return;
  if (S.stage === 'wrapper') wrapperPointerMove(p);
  else if (S.stage === 'cookie') cookiePointerMove(p);
  else if (S.stage === 'slip') slipPointerMove(p);
}

function pointerUp() {
  S.dragging = false;
  if (S.stage === 'wrapper') wrapperPointerUp();
  else if (S.stage === 'cookie') cookiePointerUp();
  else if (S.stage === 'slip') slipPointerUp();
}

let activePointer = null;
fxCanvas.addEventListener('pointerdown', (e) => {
  if (activePointer !== null) return;
  activePointer = e.pointerId;
  fxCanvas.setPointerCapture(e.pointerId);
  pointerDown({ x: e.clientX, y: e.clientY });
});
fxCanvas.addEventListener('pointermove', (e) => {
  if (activePointer !== null && e.pointerId !== activePointer) return;
  const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of events.length ? events : [e]) pointerMove({ x: ev.clientX, y: ev.clientY });
});
const endPointer = (e) => {
  if (e.pointerId !== activePointer) return;
  activePointer = null;
  pointerUp();
};
fxCanvas.addEventListener('pointerup', endPointer);
fxCanvas.addEventListener('pointercancel', endPointer);

ui.turn.addEventListener('click', () => openWrite(false));
ui.bake.addEventListener('click', bake);
ui.flag.addEventListener('click', () => {
  if (S.reported || !S.fortune) return;
  S.reported = true;
  reportFortune(S.fortune.id);
  toast('thanks, we will take a look');
});

function updateCount() { ui.count.textContent = `${ui.msg.value.length}/100`; }
ui.msg.addEventListener('input', updateCount);
ui.msg.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    bake();
  }
});

function toast(text) {
  ui.toast.textContent = text;
  ui.toast.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ui.toast.classList.remove('show'), 2200);
}

// optional mic
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Speech) {
  ui.mic.hidden = false;
  let rec = null;
  ui.mic.addEventListener('click', () => {
    if (rec) {
      rec.stop();
      return;
    }
    rec = new Speech();
    rec.lang = 'en-US';
    rec.interimResults = true;
    const before = ui.msg.value ? `${ui.msg.value.trim()} ` : '';
    rec.onresult = (ev) => {
      const said = [...ev.results].map((r) => r[0].transcript).join(' ');
      ui.msg.value = (before + said).slice(0, 100);
      updateCount();
    };
    rec.onend = () => { rec = null; S.listening = false; };
    rec.onerror = () => { rec = null; S.listening = false; };
    S.listening = true;
    rec.start();
  });
}

// optional hand tracking
ui.hand.addEventListener('click', async () => {
  if (S.handOn) {
    S.hand?.stop();
    S.hand = null;
    S.handOn = false;
    S.handCursor = null;
    ui.hand.setAttribute('aria-pressed', 'false');
    return;
  }
  toast('loading hands...');
  try {
    const { startHands } = await import('./hands.js');
    S.hand = await startHands((type, pt, pinching) => {
      if (type === 'lost') {
        S.handCursor = null;
        return;
      }
      const p = { x: pt.x * S.W, y: pt.y * S.H };
      S.handCursor = { ...p, pinching };
      if (type === 'down') pointerDown(p);
      else if (type === 'up') pointerUp();
      else pointerMove(p);
    });
    S.handOn = true;
    ui.hand.setAttribute('aria-pressed', 'true');
    toast('pinch to grab');
  } catch (e) {
    console.warn(e);
    toast('camera not available');
  }
});

// ---------- main loop ----------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  S.t += dt;
  const nextBoil = Math.floor(S.t * 7.5) % 4;
  const boilChanged = nextBoil !== S.boil;
  S.boil = nextBoil;

  if (S.stage === 'wrapper') updateWrapper();
  if (S.stage === 'slip') updateSlip();
  updateParticles(dt);

  base.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
  base.clearRect(0, 0, S.W, S.H);
  fx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
  fx.clearRect(0, 0, S.W, S.H);

  switch (S.stage) {
    case 'home':
    case 'drawing':
      drawHome(base);
      break;
    case 'fly':
      drawFly(base);
      break;
    case 'wrapper':
      drawWrapperUnder(base);
      break;
    case 'cookie':
      drawCookie(base);
      break;
    case 'slip':
    case 'reveal':
      drawCookie(base);
      drawSlip(base);
      break;
    case 'write':
      drawWrite(base);
      break;
    case 'bake':
      drawBake(base);
      break;
    default:
      break;
  }
  grain(base, S.W, S.H, 0.3);

  if (S.stage === 'wrapper') {
    drawWrapperSheet();
    drawWrapperFx(fx);
  }
  for (const c of S.crumbs) crumb(fx, c, S.boil);
  for (const s of S.stars) burstStar(fx, s, S.boil);
  if (S.handCursor) {
    const c = S.handCursor;
    draw(fx, [[c.x - 16, c.y], [c.x, c.y - 16], [c.x + 16, c.y], [c.x, c.y + 16]], { closed: true, fill: c.pinching ? ACCENT.yellow : null, width: 2.6, seed: 7, boil: S.boil });
  }
  grain(fx, S.W, S.H, 0.22);

  if (boilChanged) {
    drawIcons();
    if (S.stage === 'write') drawPicker();
  }
  requestAnimationFrame(frame);
}

// ---------- boot ----------

window.addEventListener('resize', resize);
resize();
buildPicker();
go('home');
document.fonts.load('30px "Gochi Hand"').finally(() => {
  drawIcons();
  drawPicker();
});
jarStats().then((s) => { S.stats = s || { total: 20, reads: 0, mine: 0, mine_reads: 0 }; });
requestAnimationFrame(frame);

// test hook for automated screenshots
window.__tearup = { S, go, tapBowl, pointerDown, pointerMove, pointerUp, layout };
