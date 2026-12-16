import { ACCENT, INK, WHITE, clamp, draw, grain, lerp, paperDataUrl, seeded, tracePts } from './ink.js';
import {
  DOODLES, arrow, bag, bowl, pen, burstStar, cookieGuy, crumb, doodle, eyeIcon, flagIcon, handIcon, heartIcon, micIcon, poseName, shard,
  shareIcon, soundIcon, stamp, sticker,
} from './doodles.js';
import { beginGrab, createSheet, cut, moveGrab, releaseGrab, splitAndFling, step, stress, topology, translateSheet } from './cloth.js';
import { SheetRenderer } from './sheetRenderer.js';
import { bakeFortune, drawFortune, friendlyError, heartFortune, jarStats, reportFortune } from './api.js';
import { isMuted, setMuted, sfx, unlock } from './audio.js';

// ---------- setup ----------

const stageEl = document.querySelector('.stage');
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
  sound: $('sound-btn'),
  hand: $('hand-btn'),
  turn: $('turn-btn'),
  next: $('next-btn'),
  share: $('share-btn'),
  heart: $('heart-btn'),
  flag: $('flag-btn'),
  write: $('write'),
  msg: $('msg'),
  name: $('name'),
  later: $('later-btn'),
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
  sharedId: Number(new URLSearchParams(location.search).get('f')) || null,
  shareFile: null,
  pointer: null,
  dragging: false,
  hand: null,
  handOn: false,
  crumbs: [],
  stars: [],
  shards: [],
  shake: 0,
  // stage data
  draw: null,
  wrap: null,
  cook: null,
  slip: null,
  write: { doodle: 'wow' },
  bakeAnim: null,
  bowlKick: 0,
  reported: false,
};

localStorage.removeItem('tearup.owes');
const NAME_KEY = 'tearup.name';
ui.name.value = localStorage.getItem(NAME_KEY) || '';

function go(stage) {
  S.stage = stage;
  S.at = S.t;
  ui.logo.hidden = stage === 'home';
  ui.turn.hidden = true;
  ui.next.hidden = true;
  ui.share.hidden = true;
  ui.heart.hidden = true;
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
  const bw = Math.min(W * 0.8, H * 0.5, 440);
  return {
    cx: W / 2,
    cy: H * 0.47,
    bowl: { x: W / 2, y: H * 0.54, size: Math.min(W * 0.8, H * 0.46, 420) },
    bw,
    bh: bw * 0.92,
    cookieBig: Math.min(W * 0.8, H * 0.44, 420),
    slipW: Math.min(W * 0.9, 560),
    doodle: Math.min(W * 0.42, H * 0.24, 200),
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
  if (S.stage === 'bag' && S.wrap && !S.wrap.flying) {
    if (oldW === S.W) {
      const L = layout();
      const ny = L.cy - S.wrap.bh / 2;
      translateSheet(S.wrap.sheet, 0, ny - S.wrap.by);
      S.wrap.by = ny;
    } else {
      startBag(S.fortune.tier);
    }
  }
}

// ---------- particles ----------

function spawnCrumbs(x, y, n, spread = 1) {
  for (let i = 0; i < n; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const v = (2 + Math.random() * 5) * spread;
    S.crumbs.push({
      x, y, vx: Math.cos(a) * v * 0.6, vy: Math.sin(a) * v - 3, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      size: 3 + Math.random() * 5, seed: Math.random() * 1000, color: Math.random() < 0.3 ? ACCENT.cookieDeep : ACCENT.cookie, rest: false,
    });
  }
  if (S.crumbs.length > 160) S.crumbs.splice(0, S.crumbs.length - 160);
}

function spawnStars(x, y, n, palette, power = 1, kinds = ['sparkle']) {
  for (let i = 0; i < n; i += 1) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.6;
    const v = (5 + Math.random() * 9) * power;
    S.stars.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: (Math.random() - 0.5) * 0.6, vr: (Math.random() - 0.5) * 0.12,
      size: 8 + Math.random() * 12, fill: palette[Math.floor(Math.random() * palette.length)], kind: kinds[Math.floor(Math.random() * kinds.length)],
      seed: Math.random() * 1000, alpha: 1, life: 1.5 + Math.random() * 0.8, born: S.t,
    });
  }
}

function spawnShards(x, y, n, power = 1, color = null) {
  for (let i = 0; i < n; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const v = (3 + Math.random() * 8) * power;
    S.shards.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4 * power, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.5,
      size: 5 + Math.random() * 10 * power, seed: Math.random() * 1000, alpha: 1, born: S.t, life: 0.9 + Math.random() * 0.7,
      color: color && Math.random() < 0.45 ? color : null,
    });
  }
  if (S.shards.length > 120) S.shards.splice(0, S.shards.length - 120);
}

function updateParticles(dt) {
  const k = dt * 60;
  const floor = S.H * 0.93;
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
    s.alpha = clamp(1.4 - ((S.t - s.born) / s.life) * 1.4, 0, 1);
  }
  S.stars = S.stars.filter((s) => s.alpha > 0 && s.y < S.H + 60);
  for (const s of S.shards) {
    s.vy += 0.32 * k;
    s.vx *= 0.97;
    s.x += s.vx * k;
    s.y += s.vy * k;
    s.rot += s.vr * k;
    s.alpha = clamp(1.3 - ((S.t - s.born) / s.life) * 1.3, 0, 1);
  }
  S.shards = S.shards.filter((s) => s.alpha > 0 && s.y < S.H + 60);
  S.shake *= 0.86 ** k;
  if (S.shake < 0.2) S.shake = 0;
}

const calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
function kick(px) { S.shake = Math.max(S.shake, px * (calm.matches ? 0.2 : 1)); }

function vibrate(ms) {
  if (navigator.vibrate) {
    try { navigator.vibrate(ms); } catch { /* ignore */ }
  }
}

function tierPalette(tier) {
  if (tier === 'golden') return [ACCENT.gold, ACCENT.yellow, WHITE];
  if (tier === 'fresh') return [ACCENT.red, ACCENT.pink, ACCENT.orange, WHITE];
  return [WHITE, ACCENT.yellow, ACCENT.blue];
}

const sealColor = (tier) => (tier === 'golden' ? 'rgba(244, 201, 74, 0.85)' : tier === 'fresh' ? 'rgba(224, 83, 61, 0.8)' : 'rgba(150, 190, 230, 0.8)');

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
  const kickAmt = Math.max(0, S.bowlKick - S.t);
  const shake = S.stage === 'drawing' ? 1 : kickAmt * 2;
  const bob = Math.sin(S.t * 2.1) * 4;
  const sx = shake ? Math.sin(S.t * 48) * 5 * shake : 0;
  const size = L.bowl.size * (1 + Math.sin(S.t * 30) * 0.015 * shake);
  if (S.stage === 'home' || S.stage === 'drawing') {
    const titleY = Math.max(L.title * 0.9 + 18, L.bowl.y - L.bowl.size * 0.72);
    handText(ctx, 'tear up', S.W / 2, titleY, L.title, { seed: 3, rot: -0.03 });
    draw(ctx, [[S.W / 2 - L.title * 1.3, titleY + L.title * 0.55], [S.W / 2, titleY + L.title * 0.5], [S.W / 2 + L.title * 1.3, titleY + L.title * 0.58]], { width: 3, seed: 5, boil: S.boil });
  }
  const bx = L.bowl.x + sx;
  const by = L.bowl.y + bob;
  const live = S.stage === 'home';
  const face = bowlFace(bx, by, size);
  bowl(ctx, bx, by, size, {
    boil: S.boil, shake, seed: 3, ...face,
    inside: live ? () => drawPeeker(ctx, bx, by, size) : null,
    over: live ? () => drawPeekerHands(ctx, bx, by, size) : null,
  });
  if (S.stage !== 'home') return;
  const statsY = L.bowl.y + L.bowl.size * 0.56;
  if (S.sharedId) {
    handText(ctx, 'someone sent you a fortune', S.W / 2, statsY, 23, { seed: 13, color: ACCENT.red, rot: -0.02 });
  } else if (S.stats) {
    handText(ctx, `${S.stats.total} fortunes in the bowl`, S.W / 2, statsY, 21, { seed: 11 });
    if (S.stats.mine > 0) drawMineRow(ctx, statsY + 32);
  }
  const a = clamp((since() - 1.2) * 1.5, 0, 1) * (0.55 + Math.sin(S.t * 3) * 0.25);
  const hx = L.bowl.x + L.bowl.size * 0.5;
  const hy = L.bowl.y - L.bowl.size * 0.42;
  hint(ctx, 'tap', Math.min(S.W - 34, hx + 22), hy - 30, a, [Math.min(S.W - 40, hx + 10), hy - 12], [L.bowl.x + L.bowl.size * 0.28, L.bowl.y - L.bowl.size * 0.16]);
}

// ---------- the cookie living in the bowl ----------
// It pops up between the bags, rests its hands on the rim, looks around and waves.
// When a cursor or finger comes close it ducks, then peeks back once you move off.

const PK = { mode: 'hidden', u: 0, next: 1.2, from: 0, to: 0, at: 0, dur: 0.4, slot: 0.5, wave: 0, shy: -10 };
const SLOTS = [0.34, 0.5, 0.66];

function pointerNearBowl(bx, by, size, radius = 0.62) {
  const p = S.pointer;
  if (!p || S.pointerAway) return false;
  return Math.hypot(p.x - bx, p.y - (by - size * 0.08)) < size * radius;
}

function movePeek(to, dur, mode) {
  PK.from = PK.u;
  PK.to = to;
  PK.at = S.t;
  PK.dur = dur;
  PK.mode = mode;
}

function updatePeek() {
  if (S.stage !== 'home') {
    PK.mode = 'hidden';
    PK.u = 0;
    PK.next = S.t + 1.4;
    return;
  }
  const L = layout();
  // a brave peek (while you hover) only ducks if you come really close
  const near = pointerNearBowl(L.bowl.x, L.bowl.y, L.bowl.size, PK.brave ? 0.3 : 0.62);
  // tween
  if (PK.dur > 0) {
    const k = clamp((S.t - PK.at) / PK.dur, 0, 1);
    const e = PK.to > PK.from ? ease.back(k) : ease.inOut(k);
    PK.u = lerp(PK.from, PK.to, e);
  }
  const settled = S.t - PK.at >= PK.dur;
  if (near && PK.u > 0.05 && PK.mode !== 'duck') {
    // eep: duck back down fast
    movePeek(0, 0.16, 'duck');
    PK.brave = false;
    PK.wave = 0;
    PK.shy = S.t;
    sfx.duck();
    return;
  }
  switch (PK.mode) {
    case 'hidden':
    case 'duck':
      if (!settled) break;
      if (near) {
        // you keep hovering: after a while it dares to peek its eyes out at you
        if (S.t - PK.shy > 2.6) {
          PK.brave = true;
          movePeek(0.42, 0.9, 'brave');
          sfx.peek();
        }
        PK.next = Math.max(PK.next, S.t + 0.8);
        break;
      }
      if (S.t > PK.next) {
        const shy = PK.mode === 'duck' || S.t - PK.shy < 3;
        PK.slot = shy ? PK.slot : SLOTS[Math.floor(Math.random() * SLOTS.length)];
        // after a scare it only peeks its eyes out first
        movePeek(shy ? 0.55 : 1, shy ? 0.7 : 0.45, shy ? 'sneak' : 'rise');
        sfx.peek();
      } else if (PK.mode === 'duck') {
        PK.mode = 'hidden';
        PK.next = S.t + 1.1;
      }
      break;
    case 'sneak':
      if (settled && S.t - PK.at > 1.6) movePeek(1, 0.4, 'rise');
      break;
    case 'brave':
      if (!pointerNearBowl(L.bowl.x, L.bowl.y, L.bowl.size)) {
        PK.brave = false;
        movePeek(1, 0.4, 'rise');
      }
      break;
    case 'rise':
      if (settled) {
        PK.mode = 'up';
        PK.stay = S.t + 2.6 + Math.random() * 2.2;
        PK.wave = Math.random() < 0.55 ? S.t + 0.5 + Math.random() * 0.8 : 0;
      }
      break;
    case 'up':
      if (S.t > PK.stay) {
        movePeek(0, 0.4, 'hidden');
        PK.next = S.t + 0.4 + 1.6 + Math.random() * 2.8;
        PK.wave = 0;
      }
      break;
    default:
      break;
  }
}

function peekGeometry(bx, by, size) {
  const cs = size * 0.42;
  const rim = by - size * 0.03;
  const x = bx + (PK.slot - 0.5) * size * 0.9;
  const y = rim + cs * 0.55 - PK.u * cs * 0.8;
  return { cs, rim, x, y };
}

function peekLook(g) {
  const p = S.pointer;
  if (p && !S.pointerAway) {
    const dx = p.x - g.x;
    const dy = p.y - (g.y - g.cs * 0.07);
    const l = Math.hypot(dx, dy) || 1;
    const k = clamp(l / (g.cs * 1.2), 0, 1);
    return [(dx / l) * k, (dy / l) * k];
  }
  // nobody around: glance left and right, up at the title now and then
  const t = S.t * 0.5;
  return [Math.sin(t * 1.3) * 0.8, -0.3 + Math.sin(t * 0.7) * 0.4];
}

function drawPeeker(ctx, bx, by, size) {
  if (PK.u < 0.01) return;
  const g = peekGeometry(bx, by, size);
  const scared = PK.mode === 'duck' || PK.mode === 'sneak' || PK.mode === 'brave';
  const squash = PK.mode === 'duck' ? 1 - 0.15 * (1 - clamp((S.t - PK.at) / 0.16, 0, 1)) : 1;
  cookieGuy(ctx, g.x, g.y, g.cs, {
    pose: scared ? 'bowlo' : 'bowl', t: S.t, boil: S.boil, seed: 9, phase: 2.3,
    look: peekLook(g), shadow: false, fx: false, sx: 2 - squash, sy: squash,
  });
}

function drawPeekerHands(ctx, bx, by, size) {
  const g = peekGeometry(bx, by, size);
  const h = clamp((PK.u - 0.6) / 0.4, 0, 1);
  if (h <= 0) return;
  const P = pen(ctx, g.x, g.rim, g.cs, { boil: S.boil, seed: 21 });
  const r = 6.5 * h;
  const waving = PK.wave && S.t > PK.wave && S.t < PK.wave + 1.4;
  // left hand rests on the rim
  P.blob(33, 50 - r * 0.2, r, r * 0.85, { fill: WHITE, w: 0.9 });
  if (waving) {
    // right arm comes up over the rim and waves
    const k = clamp((S.t - PK.wave) / 0.2, 0, 1) * clamp((PK.wave + 1.4 - S.t) / 0.2, 0, 1);
    const sw = Math.sin((S.t - PK.wave) * 13) * 7 * k;
    const hx = 78 + sw;
    const hy = 50 - 30 * k;
    const pts = [[62, 52], [72, 44 - 8 * k], [hx, hy + 4]];
    ctx.save();
    const tf = pts.map(P.tf);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = g.cs * 0.085;
    ctx.beginPath();
    ctx.moveTo(tf[0][0], tf[0][1]);
    ctx.quadraticCurveTo(tf[1][0], tf[1][1], tf[2][0], tf[2][1]);
    ctx.stroke();
    ctx.strokeStyle = S.fortune && S.fortune.tier === 'golden' ? ACCENT.gold : ACCENT.cookie;
    ctx.lineWidth = g.cs * 0.085 - P.lw * 1.8;
    ctx.stroke();
    ctx.restore();
    P.blob(hx, hy, r * 1.05, r * 0.95, { fill: WHITE, w: 0.9 });
    // little motion ticks beside the waving hand
    if (k > 0.8) P.ticks(hx + 9, hy - 6, 0.9, 0.9);
  } else {
    P.blob(67, 50 - r * 0.2, r, r * 0.85, { fill: WHITE, w: 0.9 });
  }
}

// the bowl's own face blinks and follows you
function bowlFace(bx, by, size) {
  const blink = (S.t % 4.1) < 0.12 || (S.t % 9.7) < 0.1;
  let look = [0, 0];
  const p = S.pointer;
  if (p && !S.pointerAway) {
    const dx = p.x - bx;
    const dy = p.y - (by + size * 0.23);
    const l = Math.hypot(dx, dy) || 1;
    const k = clamp(l / (size * 0.5), 0, 1);
    look = [(dx / l) * k, (dy / l) * k];
  } else if (PK.u > 0.3) {
    look = [(PK.slot - 0.5) * 2, -1];
  }
  return { blink, look, worried: PK.mode === 'duck' && S.t - PK.at < 0.9 };
}

// "yours  (eye) 7  (heart) 5": how your fortunes are doing
function drawMineRow(ctx, y) {
  const reads = String(S.stats.mine_reads || 0);
  const hearts = String(S.stats.mine_hearts || 0);
  ctx.save();
  ctx.font = font(21);
  const wYours = ctx.measureText('yours').width;
  const wReads = ctx.measureText(reads).width;
  const wHearts = ctx.measureText(hearts).width;
  ctx.restore();
  const gap = 10;
  const icon = 26;
  const total = wYours + gap * 2 + icon + 4 + wReads + gap * 2 + icon + 4 + wHearts;
  let x = S.W / 2 - total / 2;
  handText(ctx, 'yours', x, y, 21, { seed: 12, align: 'left' });
  x += wYours + gap * 2;
  eyeIcon(ctx, x + icon / 2, y, icon, S.boil);
  x += icon + 4;
  handText(ctx, reads, x, y, 21, { seed: 14, align: 'left' });
  x += wReads + gap * 2;
  const pulse = S.heartPulse ? 1 + Math.max(0, Math.sin((S.t - S.heartPulse) * 9)) * 0.35 * clamp(1 - (S.t - S.heartPulse) / 2.4, 0, 1) : 1;
  heartIcon(ctx, x + icon / 2, y, icon * pulse, S.boil, Number(hearts) > 0);
  S.heartAnchor = { x: x + icon / 2, y };
  x += icon + 4;
  handText(ctx, hearts, x, y, 21, { seed: 15, align: 'left', color: S.heartPulse && S.t - S.heartPulse < 2.4 ? ACCENT.red : INK });
}

const SEEN_HEARTS = 'tearup.seenHearts';
function gotStats(stats) {
  if (!stats) return;
  S.stats = stats;
  const seen = Number(localStorage.getItem(SEEN_HEARTS) || 0);
  const now = stats.mine_hearts || 0;
  if (now > seen && S.stage === 'home') {
    const more = now - seen;
    setTimeout(() => {
      S.heartPulse = S.t;
      const a = S.heartAnchor || { x: S.W / 2, y: S.H * 0.8 };
      spawnStars(a.x, a.y, Math.min(14, 4 + more * 2), [ACCENT.heart, ACCENT.pink, WHITE], 0.7, ['heart']);
      sfx.reveal('common');
      toast(more === 1 ? '+1 heart on your fortunes' : `+${more} hearts on your fortunes`);
    }, 900);
  }
  localStorage.setItem(SEEN_HEARTS, String(now));
}

async function tapBowl() {
  go('drawing');
  sfx.shake();
  vibrate(10);
  const started = S.t;
  const shared = S.sharedId;
  const fortune = await drawFortune(shared);
  if (shared) {
    S.sharedId = null;
    history.replaceState(null, '', location.pathname);
  }
  const wait = Math.max(0, 0.7 - (S.t - started));
  setTimeout(() => {
    S.fortune = fortune;
    S.reported = false;
    ui.flag.setAttribute('aria-pressed', 'false');
    ui.flag.setAttribute('aria-label', 'Report this fortune');
    S.shareFile = null;
    const L = layout();
    S.draw = { from: { x: L.bowl.x, y: L.bowl.y - L.bowl.size * 0.12 }, at: S.t };
    sfx.pop();
    go('fly');
  }, wait * 1000);
}

// ---------- the bag: fly in, tear open ----------

function cookieInBag(ctx, bw, bh, o) {
  const cs = bw * 0.6;
  cookieGuy(ctx, o.x ?? bw / 2, o.y ?? bh * 0.53, cs, {
    pose: o.pose || 'wow', t: S.t, boil: S.boil, seed: 2, golden: o.golden, look: o.look, shadow: false, fx: o.fx,
  });
}

function bagCanvas(bw, bh, tier, withCookie, pose) {
  const c = document.createElement('canvas');
  c.width = Math.round(bw * S.dpr);
  c.height = Math.round(bh * S.dpr);
  const g = c.getContext('2d');
  g.scale(S.dpr, S.dpr);
  if (withCookie) cookieInBag(g, bw, bh, { pose, golden: tier === 'golden', fx: false });
  bag(g, bw, bh, { boil: S.boil, tier });
  grain(g, bw, bh, 0.2);
  return c;
}

function drawFly(ctx) {
  const L = layout();
  const tt = S.t - S.draw.at;
  const p = ease.out(tt / 0.75);
  const { bw, bh } = L;
  const x = lerp(S.draw.from.x, L.cx, p);
  const y = lerp(S.draw.from.y, L.cy, p) - Math.sin(p * Math.PI) * S.H * 0.14;
  const s = lerp(0.25, 1, ease.back(tt / 0.75));
  if (!S.draw.tex || S.draw.texBoil !== S.boil) {
    S.draw.tex = bagCanvas(bw, bh, S.fortune.tier, true, 'sleepy');
    S.draw.texBoil = S.boil;
  }
  const fade = clamp(1 - tt * 2.5, 0, 1);
  if (fade > 0) {
    ctx.save();
    ctx.globalAlpha = fade;
    drawHome(ctx);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((1 - p) * -0.9 + Math.sin(S.t * 3) * 0.02);
  ctx.scale(s * (1 + Math.sin(tt * 18) * 0.04 * (1 - p)), s);
  ctx.drawImage(S.draw.tex, -bw / 2, -bh / 2, bw, bh);
  ctx.restore();
  if (tt > 0.8) {
    sfx.crinkle(1);
    kick(4);
    startBag(S.fortune.tier);
  }
}

function startBag(tier) {
  const L = layout();
  const { bw, bh } = L;
  const bx = L.cx - bw / 2;
  const by = L.cy - bh / 2;
  const cell = clamp(bw / 40, 7, 11);
  const sheet = createSheet({ x: bx, y: by, width: bw, height: bh, columns: Math.round(bw / cell), rows: Math.round(bh / cell), irregularity: 0.35 });
  S.wrap = {
    sheet, bw, bh, bx, by, tier, texBoil: -1, path: [], tearing: false, flying: null, lastBreak: 0, lastCrinkle: 0, started: false, tornRatio: 0, strain: 0,
  };
  go('bag');
}

function bagPointerDown(p) {
  const w = S.wrap;
  if (!w || w.flying) return;
  const pad = 30;
  const inside = p.x > w.bx - pad && p.x < w.bx + w.bw + pad && p.y > w.by - pad && p.y < w.by + w.bh + pad;
  if (!inside) return;
  w.tearing = true;
  w.started = true;
  w.prev = p;
  w.path = [p];
  w.dragLen = 0;
  w.brokenAtDown = w.sheet.brokenCount;
  const radius = clamp(w.bw * 0.1, 28, 46);
  // grabbing near an edge rips the seal itself loose
  for (const q of w.sheet.particles) {
    if (q.pinned && Math.hypot(q.x - p.x, q.y - p.y) < radius * 0.9) q.pinned = false;
  }
  beginGrab(w.sheet, p, radius);
  sfx.crinkle(1);
  kick(2);
}

function bagPointerMove(p) {
  const w = S.wrap;
  if (!w || !w.tearing || w.flying) return;
  moveGrab(w.sheet, p);
  const d = Math.hypot(p.x - w.prev.x, p.y - w.prev.y);
  if (d < 3) return;
  const broken = stress(w.sheet, w.prev, p, clamp(w.bw * 0.05, 15, 26), 1.3);
  w.segment = { from: w.prev, to: p };
  w.prev = p;
  w.path.push(p);
  w.dragLen += d;
  if (S.t - w.lastCrinkle > 0.05) {
    w.lastCrinkle = S.t;
    sfx.crinkle(clamp(d / 14, 0.3, 1.4));
  }
  if (broken > 0) onBagBreak(broken, p);
  const tornNow = w.sheet.brokenCount - w.brokenAtDown;
  if (w.dragLen > w.bw * 0.65 && tornNow > 10) finishBag();
}

function onBagBreak(n, p) {
  const w = S.wrap;
  spawnShards(p.x, p.y, Math.min(4, 1 + n), 0.7, sealColor(w.tier));
  kick(Math.min(7, 2 + n));
  if (S.t - w.lastBreak > 0.06) {
    w.lastBreak = S.t;
    sfx.rip(Math.min(1.3, 0.4 + n * 0.2));
    vibrate(8);
  }
}

function bagPointerUp() {
  const w = S.wrap;
  if (!w || !w.tearing) return;
  w.tearing = false;
  w.segment = null;
  releaseGrab(w.sheet);
  if (w.dragLen < 10) {
    tapTear(w.path[0]);
    return;
  }
  const tornNow = w.sheet.brokenCount - w.brokenAtDown;
  if (w.tornRatio > 0.025 || (tornNow > 6 && w.dragLen > w.bw * 0.3)) finishBag();
}

// For people who tap instead of drag: each tap slices the bag, the third bursts it.
function tapTear(p) {
  const w = S.wrap;
  w.taps = (w.taps || []).concat([p]);
  const n = w.taps.length;
  const ang = -0.9 + Math.random() * 1.8 + (n % 2 ? Math.PI / 2 : 0);
  const half = w.bw * (0.12 + n * 0.04);
  const from = { x: p.x - Math.cos(ang) * half, y: p.y - Math.sin(ang) * half };
  const to = { x: p.x + Math.cos(ang) * half, y: p.y + Math.sin(ang) * half };
  const broken = cut(w.sheet, from, to, clamp(w.bw * 0.022, 7, 11));
  for (let i = 0; i <= 4; i += 1) spawnShards(lerp(from.x, to.x, i / 4), lerp(from.y, to.y, i / 4), 2, 0.8, sealColor(w.tier));
  sfx.rip(1.2);
  kick(6 + n * 2);
  vibrate(12);
  w.strain = 0.6;
  if (n >= 3 || broken === 0) {
    w.path = [w.taps[0], w.taps[w.taps.length - 1]];
    finishBag();
  }
}

function finishBag() {
  const w = S.wrap;
  if (w.flying) return;
  let a = w.path[0];
  let b = w.path[w.path.length - 1];
  if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 20) {
    a = { x: w.bx + w.bw / 2, y: w.by };
    b = { x: w.bx + w.bw / 2, y: w.by + w.bh };
  }
  splitAndFling(w.sheet, a, b, clamp(w.bw * 0.04, 10, 18), 0.035);
  for (const p of w.sheet.particles) p.pinned = false;
  w.flying = S.t;
  vibrate([15, 30, 25]);
  sfx.burst();
  kick(16);
  const cx = w.bx + w.bw / 2;
  const cy = w.by + w.bh / 2;
  for (const pt of w.path.filter((_, i) => i % 3 === 0)) spawnShards(pt.x, pt.y, 2, 1.2, sealColor(w.tier));
  spawnShards(cx, cy, 16, 1.5, sealColor(w.tier));
  spawnStars(cx, cy, w.tier === 'common' ? 8 : 18, tierPalette(w.tier), 1);
}

function updateBag() {
  const w = S.wrap;
  if (!w) return;
  if (w.flying) {
    step(w.sheet, { free: true, gravity: 0.6, damping: 0.995, iterations: 2, tearRatio: 99 });
  } else {
    step(w.sheet, {
      damping: w.tearing ? 0.975 : 0.9,
      gravity: 0,
      iterations: 3,
      tearRatio: w.tearing ? 2.3 : 99,
      grabStrength: 0.7,
      tearSegment: w.segment,
      tearRadius: clamp(w.bw * 0.05, 14, 24),
      pinDrift: w.tearing ? 0 : 0.05,
    });
  }
  const topo = topology(w.sheet);
  w.topo = topo;
  w.tornRatio = topo.tornRatio;
  // how hard the plastic is being pulled, for the cookie's face and wobble
  let strain = 0;
  if (w.tearing && w.prev) strain = clamp(Math.hypot(w.prev.x - w.path[0].x, w.prev.y - w.path[0].y) / (w.bw * 0.4), 0, 1);
  w.strain = lerp(w.strain, strain, 0.2);
  if (!w.flying && w.tornRatio > 0.1) finishBag();
}

function drawBagUnder(ctx) {
  const w = S.wrap;
  let look = [0, 0];
  const cx = w.bx + w.bw / 2;
  const cy = w.by + w.bh * 0.53;
  if (S.pointer) {
    const dx = S.pointer.x - cx;
    const dy = S.pointer.y - (cy - w.bw * 0.05);
    const l = Math.hypot(dx, dy) || 1;
    const k = clamp(l / (w.bw * 0.3), 0, 1);
    look = [(dx / l) * k, (dy / l) * k];
  }
  if (!w.flying) {
    const j = w.strain * 3;
    const pose = w.tearing && w.strain > 0.15 ? 'nervous' : w.started ? 'wow' : 'sleepy';
    ctx.save();
    ctx.translate((Math.random() - 0.5) * j, (Math.random() - 0.5) * j);
    cookieInBag(ctx, w.bw, w.bh, { x: cx, y: cy, pose, golden: w.tier === 'golden', look });
    ctx.restore();
    return;
  }
  // the cookie jumps out of the burst bag and grows into the snap stage
  const tt = S.t - w.flying;
  const L = layout();
  const p = clamp(tt / 0.9, 0, 1);
  const size = lerp(w.bw * 0.6, L.cookieBig, ease.back(p));
  const hop = Math.sin(Math.min(1, tt / 0.75) * Math.PI) * S.H * 0.12;
  const y = lerp(cy, L.cy, ease.inOut(p)) - hop;
  const squash = tt < 0.12 ? 1 - tt * 2 : 1 + Math.sin(tt * 14) * 0.08 * (1 - p);
  cookieGuy(ctx, L.cx, y, size, { pose: 'wow', t: S.t, boil: S.boil, seed: 2, golden: w.tier === 'golden', sx: 2 - squash, sy: squash, shadow: false });
}

function drawBagSheet() {
  const w = S.wrap;
  if (!renderer || !w || !w.topo) return;
  if (w.texBoil !== S.boil) {
    renderer.upload(bagCanvas(w.bw, w.bh, w.tier, false));
    w.texBoil = S.boil;
  }
  const alpha = w.flying ? clamp(1 - (S.t - w.flying - 0.45) * 2.2, 0, 1) : 1;
  renderer.render(w.sheet, w.topo.tris, alpha);
}

function drawBagFx(ctx) {
  const w = S.wrap;
  if (!w || !w.topo) return;
  const alpha = w.flying ? clamp(1 - (S.t - w.flying - 0.45) * 2.2, 0, 1) : 1;
  const P = w.sheet.particles;
  const e = w.topo.edges;
  if (e.length) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const r = seeded(S.boil * 13 + 1);
    // ragged torn lips: a fat white stretched edge with an ink line
    const strokeEdges = (width, color, jag) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i < e.length; i += 2) {
        const a = P[e[i]];
        const b = P[e[i + 1]];
        const mx = (a.x + b.x) / 2 + (r() - 0.5) * jag;
        const my = (a.y + b.y) / 2 + (r() - 0.5) * jag;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(mx, my);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    };
    strokeEdges(clamp(w.bw * 0.016, 4, 7), 'rgba(255, 252, 246, 0.95)', 5);
    strokeEdges(clamp(w.bw * 0.006, 1.8, 2.8), INK, 3);
    ctx.restore();
  }
  // stretch lines while pulling
  if (w.tearing && w.prev && w.strain > 0.1 && !w.flying) {
    ctx.save();
    ctx.globalAlpha = clamp(w.strain * 1.2, 0, 0.8);
    const o = w.path[0];
    for (let i = -1; i <= 1; i += 1) {
      const ang = Math.atan2(w.prev.y - o.y, w.prev.x - o.x) + Math.PI / 2;
      const off = i * clamp(w.bw * 0.03, 8, 14);
      draw(ctx, [[o.x + Math.cos(ang) * off * 1.6, o.y + Math.sin(ang) * off * 1.6], [w.prev.x + Math.cos(ang) * off * 0.5, w.prev.y + Math.sin(ang) * off * 0.5]], { width: 1.4, seed: 90 + i, boil: S.boil, amp: 1.5 });
    }
    ctx.restore();
  }
  if (!w.started) {
    const a = clamp((since() - 0.4) * 2, 0, 1) * (0.6 + Math.sin(S.t * 3) * 0.3);
    const y = w.by + w.bh + 30;
    hint(ctx, 'tear', S.W / 2, y + 36, a, [w.bx + w.bw * 0.3, y - 4], [w.bx + w.bw * 0.7, y - 10]);
  }
  if (w.flying && S.t - w.flying > 0.95) startCookie();
}

// ---------- cookie snap ----------

// a jagged crease down the middle of the 100 x 100 box
function makeSeam() {
  const r = seeded(S.t * 1000);
  const pts = [[50, -20]];
  for (let y = 14; y <= 86; y += 6) pts.push([50 + (r() - 0.5) * 7, y]);
  pts.push([50, 130]);
  return pts;
}

function startCookie() {
  S.wrap = null;
  if (renderer) renderer.clear();
  S.cook = { seam: makeSeam(), strain: 0, pulling: false, split: null, start: null, tex: null, texKey: '' };
  go('cookie');
}

function cookieTexture(size, pose) {
  const c = S.cook;
  const key = `${S.boil}${pose}${Math.round(size)}${Math.floor(S.t * 15)}`;
  if (c.tex && c.texKey === key) return c.tex;
  const box = size * 1.3;
  const cv = c.tex || document.createElement('canvas');
  cv.width = Math.round(box * S.dpr);
  cv.height = Math.round(box * S.dpr);
  const g = cv.getContext('2d');
  g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
  g.clearRect(0, 0, box, box);
  cookieGuy(g, box / 2, box / 2, size, { pose, t: S.t, boil: S.boil, seed: 2, golden: S.fortune.tier === 'golden', shadow: false });
  c.tex = cv;
  c.texKey = key;
  return cv;
}

function cookiePointerDown(p) {
  const c = S.cook;
  if (!c || c.split) return;
  c.pulling = true;
  c.start = p;
  c.base = c.strain;
  c.moved = 0;
  c.lastStrain = c.strain;
}

function cookiePointerMove(p) {
  const c = S.cook;
  if (!c || !c.pulling || c.split) return;
  const size = layout().cookieBig;
  const d = Math.hypot(p.x - c.start.x, p.y - c.start.y);
  c.moved = Math.max(c.moved, d);
  c.strain = clamp(c.base + d / (size * 0.5), 0, 1);
  sfx.strain(c.strain);
  if (c.strain > c.lastStrain + 0.18) {
    c.lastStrain = c.strain;
    const L = layout();
    spawnCrumbs(L.cx, L.cy - size * 0.1 + Math.random() * size * 0.3, 2, 0.5);
    vibrate(5);
  }
  if (c.strain >= 1) snapCookie();
}

function cookiePointerUp() {
  const c = S.cook;
  if (!c || !c.pulling || c.split) return;
  c.pulling = false;
  if (c.moved < 10) {
    // a tap: crack it a bit more each time, the third tap snaps it
    c.strain = clamp(c.base + 0.36, 0, 1);
    c.hold = S.t + 1.4;
    const L = layout();
    spawnCrumbs(L.cx, L.cy, 4, 0.7);
    sfx.strain(1);
    sfx.crinkle(0.6);
    kick(4);
    vibrate(10);
    if (c.strain >= 1) snapCookie();
    return;
  }
  if (c.strain > 0.45) snapCookie();
}

function snapCookie() {
  const c = S.cook;
  c.pulling = false;
  c.split = { at: S.t };
  const L = layout();
  const size = L.cookieBig;
  vibrate([20, 40, 30]);
  sfx.snap();
  kick(12);
  for (const [qx, qy] of c.seam) {
    if (qy < 10 || qy > 90) continue;
    spawnCrumbs(L.cx + ((qx - 50) / 100) * size, L.cy + ((qy - 50) / 100) * size, 3, 1.2);
  }
  const tier = S.fortune.tier;
  spawnStars(L.cx, L.cy - size * 0.2, tier === 'common' ? 8 : 18, tierPalette(tier), 1);
  S.slip = null;
}

function halfPose(side, size, L) {
  const c = S.cook;
  if (!c.split) {
    const s = c.strain;
    const j = s * 2.5;
    return {
      x: L.cx + side * s * size * 0.05 + (Math.random() - 0.5) * j,
      y: L.cy + (Math.random() - 0.5) * j,
      rot: side * s * 0.16,
      scale: 1,
    };
  }
  const tt = S.t - c.split.at;
  const p = ease.back(tt / 0.6);
  const settleFrom = S.slip && S.slip.revealAt ? S.slip.revealAt : null;
  const settle = settleFrom !== null && (S.stage === 'reveal' || S.stage === 'write') ? ease.inOut((S.t - settleFrom) / 0.8) : 0;
  const scale = lerp(1, 0.62, settle);
  const spread = size * 0.36 * p;
  const margin = Math.min(size * 0.48 * scale + 6, S.W / 2 - 24);
  const x = clamp(L.cx + side * spread * (1 + settle * 0.5), margin, S.W - margin);
  const bob = Math.sin(S.t * 2.2 + side) * 3 * p;
  const y = L.cy + size * 0.04 * p + settle * (S.H * 0.3) + bob;
  return { x, y, rot: side * (0.32 * p - settle * 0.1) + Math.sin(tt * 18) * 0.12 * Math.max(0, 1 - tt * 1.8), scale };
}

function drawCookie(ctx) {
  const c = S.cook;
  if (!c) return;
  const L = layout();
  const size = L.cookieBig;
  if (!c.split && !c.pulling && c.strain > 0 && S.t > (c.hold || 0)) c.strain = lerp(c.strain, 0, 0.15);
  const pose = c.split ? 'split' : c.strain > 0.12 ? 'nervous' : 'wow';
  const tex = cookieTexture(size, pose);
  const box = size * 1.3;
  const m = (q) => [((q[0] - 50) / 100) * size, ((q[1] - 50) / 100) * size];
  const seamPx = c.seam.map(m);
  const pivot = m([50, 78]);
  for (const side of [-1, 1]) {
    const hp = halfPose(side, size, L);
    ctx.save();
    ctx.translate(hp.x + pivot[0], hp.y + pivot[1]);
    ctx.rotate(hp.rot);
    ctx.scale(hp.scale, hp.scale);
    ctx.translate(-pivot[0], -pivot[1]);
    const far = side * box;
    tracePts(ctx, [...seamPx, [far, seamPx[seamPx.length - 1][1]], [far, seamPx[0][1]]], true);
    ctx.save();
    ctx.clip();
    ctx.drawImage(tex, -box / 2, -box / 2, box, box);
    ctx.restore();
    // the broken edge
    const showEdge = c.split ? 1 : clamp(c.strain * 2, 0, 1);
    if (showEdge > 0.02) {
      const edge = c.seam.filter(([, y]) => y >= 22 && y <= 22 + 46 * showEdge).map(m);
      if (edge.length > 1) draw(ctx, edge, { width: clamp(size * 0.012, 2, 3.4), seed: 88 + side, boil: S.boil, smooth: false, amp: 0.6 });
    }
    ctx.restore();
  }
  if (!c.split) {
    const a = clamp((since() - 0.7) * 2, 0, 1) * (c.strain > 0.05 ? 0 : 0.6 + Math.sin(S.t * 3) * 0.3);
    const y = L.cy + size * 0.5;
    hint(ctx, 'snap', L.cx, y + 34, a, [L.cx - size * 0.12, y + 4], [L.cx + size * 0.18, y - 2]);
    return;
  }
  if (S.t - c.split.at > 0.65 && !S.slip) startSlip();
}

// ---------- slip ----------

function slipLayout(text, width) {
  const fs = clamp(width * 0.05, 20, 28);
  const lines = wrapLines(fx, text, width * 0.84, fs);
  const height = Math.max(fs * 3.2, lines.length * fs * 1.28 + fs * 2.4) + fs * 1.1;
  return { fs, lines, height };
}

const signature = (fortune) => `from ${fortune.name || 'a stranger'}`;

function startSlip() {
  const L = layout();
  const lay = slipLayout(S.fortune.body, L.slipW);
  S.slip = { ...lay, full: L.slipW, L: L.slipW * 0.16, pulling: false, done: false, at: S.t, revealAt: 0, startX: 0, startL: 0 };
  sfx.pop();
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
  if (p.x < r.x - 60 || p.x > r.x + r.w + 60 || p.y < r.y - 70 || p.y > r.y + r.h + 70) return;
  s.pulling = true;
  s.startX = p.x;
  s.startY = p.y;
  s.startL = s.tapTo && S.t < (s.hold || 0) ? s.tapTo : s.L;
  s.lastP = p;
  s.moved = 0;
  sfx.slideStart();
}

function slipPointerMove(p) {
  const s = S.slip;
  if (!s || !s.pulling) return;
  const d = Math.abs(p.x - s.startX) * 2 + Math.abs(p.y - s.startY) * 0.6;
  s.L = clamp(s.startL + d, s.full * 0.16, s.full);
  sfx.slide(Math.hypot(p.x - s.lastP.x, p.y - s.lastP.y));
  s.lastP = p;
  s.moved = Math.max(s.moved, Math.hypot(p.x - s.startX, p.y - s.startY));
  s.tapTo = 0;
  if (s.L > s.full * 0.62) finishSlip();
}

function slipPointerUp() {
  const s = S.slip;
  if (!s || !s.pulling) return;
  s.pulling = false;
  sfx.slideStop();
  if (s.moved < 10) {
    // a tap pulls the slip out a little further each time
    s.tapTo = Math.min(s.full, s.startL + s.full * 0.24);
    s.hold = S.t + 1.4;
    sfx.write();
    sfx.crinkle(0.4);
    if (s.tapTo > s.full * 0.62) {
      s.L = s.tapTo;
      finishSlip();
    }
    return;
  }
  if (s.L > s.full * 0.4) finishSlip();
}

function finishSlip() {
  const s = S.slip;
  if (s.done) return;
  s.pulling = false;
  s.done = true;
  s.doneAt = S.t;
  s.doneFrom = s.L;
  sfx.slideStop();
}

function updateSlip() {
  const s = S.slip;
  if (!s) return;
  if (s.done && S.stage === 'slip') {
    const p = ease.out((S.t - s.doneAt) / 0.45);
    s.L = lerp(s.doneFrom, s.full, p);
    if (p >= 1) reveal();
  } else if (!s.pulling && !s.done && s.tapTo && S.t < (s.hold || 0)) {
    s.L = lerp(s.L, s.tapTo, 0.3);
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
  sfx.reveal(tier);
  kick(tier === 'common' ? 3 : 8);
  spawnStars(L.cx, S.H * 0.4, tier === 'common' ? 12 : 28, tierPalette(tier), 1.2, poseName(S.fortune.doodle) === 'love' ? ['sparkle', 'heart'] : ['sparkle']);
  setTimeout(() => {
    if (S.stage !== 'reveal') return;
    ui.turn.hidden = false;
    ui.next.hidden = false;
    ui.flag.hidden = S.fortune.id < 0;
    ui.share.hidden = S.fortune.id < 0;
    drawIcons();
  }, 1300);
  prepareShare();
}

function drawSlipPaper(ctx, r, lay, fortune) {
  ctx.save();
  ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
  ctx.rotate(r.rot);
  const hw = r.w / 2;
  const hh = r.h / 2;
  const pts = [[-hw, -hh, 1], [hw, -hh, 1], [hw, hh, 1], [-hw, hh, 1]];
  draw(ctx, pts, { closed: true, fill: WHITE, width: 2.4, seed: 23, boil: S.boil, smooth: false, amp: 0.8 });
  ctx.save();
  ctx.beginPath();
  ctx.rect(-hw + 2, -hh + 2, r.w - 4, r.h - 4);
  ctx.clip();
  const lineH = lay.fs * 1.28;
  const top = -((lay.lines.length - 1) * lineH) / 2 - lay.fs * (fortune.noSig ? 0.4 : 0.95);
  lay.lines.forEach((line, i) => {
    handText(ctx, line, 0, top + i * lineH, lay.fs, { seed: 100 + i });
  });
  if (!fortune.noSig) handText(ctx, signature(fortune), 0, hh - lay.fs * 1.72, lay.fs * 0.78, { seed: 200, rot: -0.03 });
  handText(ctx, luckyNumbers(fortune.id), 0, hh - lay.fs * 0.75, lay.fs * 0.62, { seed: 300, color: ACCENT.red });
  ctx.restore();
  if (!r.full) {
    // the curled roll at the right end
    draw(ctx, [[hw - 6, -hh - 3], [hw + 10, -hh + 2], [hw + 14, 0], [hw + 10, hh - 2], [hw - 6, hh + 3]], { width: 2.4, fill: WHITE, seed: 29, boil: S.boil });
    draw(ctx, [[hw + 2, -hh * 0.5], [hw + 7, 0], [hw + 2, hh * 0.5]], { width: 1.5, seed: 31, boil: S.boil });
  } else {
    if (fortune.tier === 'golden') sticker(ctx, hw - 8, -hh + 4, lay.fs * 1.9, S.boil, ACCENT.gold);
    if (fortune.tier === 'fresh') stamp(ctx, hw - lay.fs * 1.3, -hh + 2, lay.fs * 2, S.boil);
  }
  ctx.restore();
}

function drawSlip(ctx) {
  const s = S.slip;
  if (!s) return;
  const r = slipRect();
  drawSlipPaper(ctx, r, s, S.fortune);
  if (S.stage === 'slip' && !s.done) {
    const a = clamp((S.t - s.at - 0.6) * 2, 0, 1) * (s.L > s.full * 0.2 ? 0 : 0.6 + Math.sin(S.t * 3) * 0.3);
    if (r.x + r.w + 110 < S.W && S.W > 600) {
      hint(ctx, 'pull', r.x + r.w + 70, r.y - 34, a, [r.x + r.w + 24, r.y + r.h / 2], [r.x + r.w + 96, r.y + r.h / 2 + 4]);
    } else {
      const y = r.y + r.h + 34;
      hint(ctx, 'pull', S.W / 2, y + 34, a, [S.W / 2 - 40, y], [S.W / 2 + 50, y - 4]);
    }
  }
  if (S.stage === 'reveal' || S.stage === 'write') {
    const L = layout();
    const pop = ease.back((S.t - s.revealAt - 0.25) / 0.55);
    if (pop > 0.01) {
      const space = r.y - 64;
      const ds = Math.min(L.doodle, space * 1.05) * pop;
      const hop = Math.abs(Math.sin(S.t * 3.2)) * ds * 0.05;
      doodle(ctx, S.fortune.doodle, L.cx, r.y - ds * 0.44 - hop, ds, { boil: S.boil, seed: 4, t: S.t });
    }
    const metaA = clamp((S.t - s.revealAt - 0.8) * 2, 0, 1);
    if (metaA > 0) {
      ctx.save();
      ctx.globalAlpha = metaA;
      const y = r.y + r.h + 34;
      const f = S.fortune;
      if (f.id < 0) {
        const w = handText(ctx, `${f.reads}`, L.cx + 16, y, 22, { seed: 41 });
        eyeIcon(ctx, L.cx + 16 - w / 2 - 20, y, 28, S.boil);
      } else {
        // reads on the left, the heart you can give on the right
        eyeIcon(ctx, L.cx - 66, y, 28, S.boil);
        handText(ctx, `${f.reads}`, L.cx - 46, y, 22, { seed: 41, align: 'left' });
        handText(ctx, `${f.hearts || 0}`, L.cx + 58, y, 22, { seed: 42, align: 'left', color: f.hearted ? ACCENT.red : INK });
        if (S.stage === 'reveal') placeHeart(L.cx + 32, y);
      }
      ctx.restore();
    }
  }
}

function placeHeart(x, y) {
  const left = `${Math.round(x)}px`;
  const top = `${Math.round(y)}px`;
  if (ui.heart.style.left !== left) ui.heart.style.left = left;
  if (ui.heart.style.top !== top) ui.heart.style.top = top;
  if (ui.heart.hidden) {
    ui.heart.hidden = false;
    ui.heart.setAttribute('aria-pressed', String(!!S.fortune.hearted));
    drawIcons();
  }
}

function toggleHeart() {
  const f = S.fortune;
  if (!f || f.id < 0) return;
  unlock();
  f.hearted = !f.hearted;
  f.hearts = Math.max(0, (f.hearts || 0) + (f.hearted ? 1 : -1));
  ui.heart.setAttribute('aria-pressed', String(f.hearted));
  ui.heart.classList.remove('beat');
  void ui.heart.offsetWidth;
  ui.heart.classList.add('beat');
  drawIcons();
  if (f.hearted) {
    const b = ui.heart.getBoundingClientRect();
    spawnStars(b.left + b.width / 2, b.top + b.height / 2, 10, [ACCENT.heart, ACCENT.pink, WHITE], 0.75, ['heart']);
    sfx.pop();
    sfx.land();
    vibrate(12);
  } else {
    sfx.tap();
  }
  const id = f.id;
  heartFortune(id, f.hearted).then((count) => {
    if (typeof count === 'number' && S.fortune && S.fortune.id === id) S.fortune.hearts = count;
  });
}

// ---------- share ----------

function shareUrl(f) {
  return `${location.origin}${location.pathname}?f=${f.id}`;
}

// A picture of the fortune: the writer's cookie standing on the slip.
function shareCard(f) {
  const W = 540;
  const H = 720;
  const k = 2;
  const c = document.createElement('canvas');
  c.width = W * k;
  c.height = H * k;
  const g = c.getContext('2d');
  g.scale(k, k);
  g.fillStyle = '#f6ece0';
  g.fillRect(0, 0, W, H);
  handText(g, 'tear up', W / 2, 62, 46, { seed: 3, rot: -0.03 });
  draw(g, [[W / 2 - 62, 92], [W / 2, 89], [W / 2 + 62, 94]], { width: 2.6, seed: 5, boil: 0 });
  const lay = slipLayout(f.body, 460);
  lay.height -= lay.fs * 1.1;
  const r = { x: (W - 460) / 2, y: 480 - lay.height / 2, w: 460, h: lay.height, rot: -0.02, full: true };
  doodle(g, f.doodle, W / 2, r.y - 116, 270, { boil: 1, seed: 4, t: 1.2 });
  drawSlipPaper(g, r, lay, { ...f, noSig: true });
  // the writer's name, big and signed under the slip
  const sig = f.name || 'a stranger';
  const sy = r.y + r.h + 52;
  const sw = handText(g, sig, W / 2 + 22, sy, 38, { seed: 21, rot: -0.04 });
  handText(g, 'from', W / 2 + 22 - sw / 2 - 40, sy + 3, 26, { seed: 22, rot: -0.04 });
  draw(g, [[W / 2 + 22 - sw / 2 - 6, sy + 24], [W / 2 + 22, sy + 21], [W / 2 + 22 + sw / 2 + 8, sy + 25]], { width: 2.4, seed: 23, boil: 0 });
  handText(g, 'open one, pass one on', W / 2, H - 42, 22, { seed: 17, color: ACCENT.red });
  return c;
}

function prepareShare() {
  const f = S.fortune;
  if (!f || f.id < 0) return;
  const id = f.id;
  shareCard(f).toBlob((blob) => {
    if (blob && S.fortune && S.fortune.id === id) S.shareFile = new File([blob], 'tear-up.png', { type: 'image/png' });
  }, 'image/png');
}

// Called straight from the click so mobile browsers keep the gesture.
function share() {
  const f = S.fortune;
  if (!f || f.id < 0) return;
  unlock();
  sfx.tap();
  const url = shareUrl(f);
  const text = 'a fortune for you';
  const done = () => toast('sent');
  const copy = () => {
    const ok = () => toast('link copied');
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(ok, () => toast(url));
    else toast(url);
  };
  if (navigator.share) {
    const withFile = S.shareFile && navigator.canShare && navigator.canShare({ files: [S.shareFile] });
    const data = withFile ? { files: [S.shareFile], title: 'tear up', text: `${text} ${url}` } : { title: 'tear up', text, url };
    navigator.share(data).then(done, (e) => {
      if (e && e.name !== 'AbortError') copy();
    });
    return;
  }
  copy();
}

// ---------- write + bake ----------

function openWrite() {
  ui.error.textContent = '';
  go('write');
  S.write.pickedAt = S.t;
  drawPicker();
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
      sfx.pop();
      [...ui.picker.children].forEach((el) => el.setAttribute('aria-checked', String(el === b)));
      drawPicker();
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
    doodle(g, DOODLES[i], 60, 58, on ? 112 : 100, { boil: on ? S.boil : 0, seed: i + 1, t: on ? S.t : 0, still: !on, shadow: false, fx: on });
  });
}

function drawWrite(ctx) {
  const L = layout();
  const rect = ui.write.getBoundingClientRect();
  const space = rect.top - 64;
  const ds = clamp(space * 1.05, 60, L.doodle);
  const pop = ease.back((S.t - (S.write.pickedAt || S.at)) / 0.45);
  const y = Math.max(58 + ds * 0.4, rect.top - ds * 0.46);
  doodle(ctx, S.write.doodle, L.cx, y - Math.abs(Math.sin(S.t * 3)) * 4, ds * (0.8 + pop * 0.2), { boil: S.boil, seed: 4, t: S.t });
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
  sfx.tap();
  try {
    const name = ui.name.value.trim().replace(/\s+/g, ' ').slice(0, 20);
    localStorage.setItem(NAME_KEY, name);
    const res = await bakeFortune(text, S.write.doodle, name);
    ui.msg.value = '';
    updateCount();
    if (S.stats) S.stats.total = res && res.total ? res.total : S.stats.total + 1;
    if (S.stats) S.stats.mine += 1;
    startBake(text, S.write.doodle, name);
  } catch (e) {
    shakeWrite(friendlyError(e.server ? e.message : ''));
  } finally {
    ui.bake.disabled = false;
  }
}

function shakeWrite(msg) {
  sfx.error();
  ui.error.textContent = msg;
  ui.write.classList.remove('shake');
  void ui.write.offsetWidth;
  ui.write.classList.add('shake');
}

function startBake(text, doodleName, name) {
  const L = layout();
  const lay = slipLayout(text, L.slipW);
  S.bakeAnim = { text, doodle: doodleName, name, lay, at: S.t };
  S.cook = null;
  S.slip = null;
  S.crumbs = [];
  sfx.bake();
  go('bake');
  ui.logo.hidden = false;
}

function drawBake(ctx) {
  const b = S.bakeAnim;
  const L = layout();
  const t = S.t - b.at;
  const cy = L.cy;
  const full = L.slipW;
  const pose = poseName(b.doodle);
  if (t < 0.65) {
    // roll the slip up
    const p = ease.inOut(t / 0.6);
    const w = lerp(full, full * 0.14, p);
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.cx - full / 2 - 10, 0, w + 10, S.H);
    ctx.clip();
    drawSlipPaper(ctx, { x: L.cx - full / 2, y: cy - b.lay.height / 2, w: full, h: b.lay.height, rot: 0, full: true }, b.lay, { id: 0, tier: 'common', name: b.name });
    ctx.restore();
    const ex = L.cx - full / 2 + w;
    const hh = b.lay.height / 2;
    draw(ctx, [[ex - 4, cy - hh - 3], [ex + 12, cy - hh + 2], [ex + 16, cy], [ex + 12, cy + hh - 2], [ex - 4, cy + hh + 3]], { width: 2.4, fill: WHITE, seed: 29, boil: S.boil });
    draw(ctx, [[ex + 4, cy - hh * 0.5], [ex + 9, cy], [ex + 4, cy + hh * 0.5]], { width: 1.5, seed: 31, boil: S.boil });
    doodle(ctx, pose, L.cx, cy - b.lay.height / 2 - L.doodle * 0.44, L.doodle * (1 - p), { boil: S.boil, seed: 4, t: S.t });
  }
  const bw = L.bw * 0.8;
  const bh = bw * 0.92;
  if (t > 0.5 && t < 1.45) {
    // the new cookie pops out, then the bag drops over it
    const p = ease.back((t - 0.5) / 0.4);
    const cs = bw * 0.6 * clamp(p, 0, 1.2);
    ctx.save();
    ctx.translate(L.cx - bw / 2, cy - bh / 2);
    cookieGuy(ctx, bw / 2, bh * 0.53, cs, { pose, t: S.t, boil: S.boil, seed: 2, shadow: false, fx: false });
    if (t > 0.95) {
      const q = ease.out((t - 0.95) / 0.35);
      ctx.translate(0, lerp(-S.H * 0.6, 0, q));
      bag(ctx, bw, bh, { boil: S.boil, tier: 'common' });
      if (q >= 1 && !b.sealed) {
        b.sealed = true;
        sfx.crinkle(1.4);
        kick(4);
      }
    }
    ctx.restore();
  }
  if (t >= 1.45) {
    if (!b.tex || b.texBoil !== S.boil) {
      b.tex = bagCanvas(bw, bh, 'common', true, pose);
      b.texBoil = S.boil;
    }
    const p = ease.inOut((t - 1.45) / 0.8);
    const x = lerp(L.cx, L.bowl.x, p);
    const y = lerp(cy, L.bowl.y - L.bowl.size * 0.12, p) - Math.sin(p * Math.PI) * S.H * 0.18;
    const s = lerp(1, 0.28, p);
    if (t < 2.25) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p * 0.9);
      ctx.scale(s, s);
      ctx.drawImage(b.tex, -bw / 2, -bh / 2, bw, bh);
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
    sfx.land();
    spawnStars(L.bowl.x, L.bowl.y - L.bowl.size * 0.2, 8, [ACCENT.yellow, WHITE, ACCENT.pink], 0.7, ['sparkle', 'heart']);
  }
  if (t > 2.6) {
    S.bakeAnim = null;
    S.fortune = null;
    go('home');
    jarStats().then(gotStats);
  }
}

// ---------- icons in buttons ----------

function drawIcons() {
  const sc = ui.sound.firstElementChild.getContext('2d');
  sc.clearRect(0, 0, 44, 44);
  soundIcon(sc, 22, 22, 36, S.boil, !isMuted());
  const hc = ui.hand.firstElementChild.getContext('2d');
  hc.clearRect(0, 0, 44, 44);
  handIcon(hc, 22, 22, 36, S.boil, S.handOn);
  if (!ui.heart.hidden) {
    const hh = ui.heart.firstElementChild.getContext('2d');
    hh.clearRect(0, 0, 44, 44);
    heartIcon(hh, 22, 23, 40, S.boil, !!(S.fortune && S.fortune.hearted));
  }
  if (!ui.share.hidden) {
    const shc = ui.share.firstElementChild.getContext('2d');
    shc.clearRect(0, 0, 36, 36);
    shareIcon(shc, 18, 18, 32, S.boil);
  }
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

// ---------- input ----------

function pointerDown(p) {
  unlock();
  S.pointerAway = false;
  S.pointer = p;
  S.dragging = true;
  const st = S.stage;
  if (st === 'home') {
    const L = layout();
    if (Math.hypot(p.x - L.bowl.x, p.y - L.bowl.y) < L.bowl.size * 0.6) tapBowl();
  } else if (st === 'bag') bagPointerDown(p);
  else if (st === 'cookie') cookiePointerDown(p);
  else if (st === 'slip') slipPointerDown(p);
}

function pointerMove(p) {
  S.pointer = p;
  if (!S.dragging) return;
  if (S.stage === 'bag') bagPointerMove(p);
  else if (S.stage === 'cookie') cookiePointerMove(p);
  else if (S.stage === 'slip') slipPointerMove(p);
}

function pointerUp() {
  S.dragging = false;
  if (S.stage === 'bag') bagPointerUp();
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
  if (activePointer !== null && e.pointerId !== activePointer) {
    return;
  }
  const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of events.length ? events : [e]) pointerMove({ x: ev.clientX, y: ev.clientY });
});
const endPointer = (e) => {
  if (e.pointerType !== 'mouse') {
    // a lifted finger is gone; let the bowl cookie come back out
    clearTimeout(endPointer.away);
    endPointer.away = setTimeout(() => { if (!S.dragging) S.pointerAway = true; }, 700);
  }
  if (e.pointerId !== activePointer) return;
  activePointer = null;
  pointerUp();
};
fxCanvas.addEventListener('pointerup', endPointer);
fxCanvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') S.pointerAway = true; });
fxCanvas.addEventListener('pointerenter', () => { S.pointerAway = false; });
fxCanvas.addEventListener('pointercancel', endPointer);
window.addEventListener('keydown', unlock, { once: true });

ui.turn.addEventListener('click', () => {
  unlock();
  sfx.tap();
  openWrite();
});
ui.next.addEventListener('click', () => {
  unlock();
  sfx.tap();
  S.cook = null;
  S.slip = null;
  S.crumbs = [];
  tapBowl();
});
ui.later.addEventListener('click', () => {
  sfx.tap();
  ui.msg.blur();
  S.cook = null;
  S.slip = null;
  S.crumbs = [];
  S.fortune = null;
  go('home');
});
ui.share.addEventListener('click', share);
ui.heart.addEventListener('click', toggleHeart);
ui.bake.addEventListener('click', bake);
ui.flag.addEventListener('click', () => {
  if (!S.fortune) return;
  S.reported = !S.reported;
  ui.flag.setAttribute('aria-pressed', String(S.reported));
  ui.flag.setAttribute('aria-label', S.reported ? 'Undo report' : 'Report this fortune');
  sfx.tap();
  reportFortune(S.fortune.id, !S.reported);
  drawIcons();
  toast(S.reported ? 'reported, tap again to undo' : 'report undone');
});
ui.sound.setAttribute('aria-pressed', String(!isMuted()));
ui.sound.addEventListener('click', () => {
  unlock();
  setMuted(!isMuted());
  ui.sound.setAttribute('aria-pressed', String(!isMuted()));
  sfx.tap();
  drawIcons();
});

function updateCount() { ui.count.textContent = `${ui.msg.value.length}/100`; }
ui.msg.addEventListener('input', () => {
  updateCount();
  sfx.write();
});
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
  unlock();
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

  updatePeek();
  if (S.stage === 'bag') updateBag();
  if (S.stage === 'slip') updateSlip();
  updateParticles(dt);

  if (S.shake > 0) {
    const a = S.shake;
    stageEl.style.transform = `translate(${((Math.random() - 0.5) * a).toFixed(1)}px, ${((Math.random() - 0.5) * a).toFixed(1)}px) rotate(${((Math.random() - 0.5) * a * 0.002).toFixed(4)}rad)`;
  } else if (stageEl.style.transform) {
    stageEl.style.transform = '';
  }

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
    case 'bag':
      drawBagUnder(base);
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

  if (S.stage === 'bag') {
    drawBagSheet();
    drawBagFx(fx);
  }
  for (const c of S.crumbs) crumb(fx, c, S.boil);
  for (const s of S.shards) shard(fx, s, S.boil);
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
jarStats().then((s) => { if (s) gotStats(s); else S.stats = { total: 20, reads: 0, mine: 0, mine_reads: 0, mine_hearts: 0 }; });
requestAnimationFrame(frame);

// test hook for automated screenshots
window.__tearup = { S, PK, go, tapBowl, pointerDown, pointerMove, pointerUp, layout };
