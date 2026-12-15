// Original doodle characters and props, drawn as boiling marker lines.
import { ACCENT, INK, WHITE, clamp, draw, ellipseCtrl, hatch, inkDot, seeded } from './ink.js';

export const DOODLES = ['winner', 'star', 'cat', 'trophy', 'ghost', 'clover'];

function pen(ctx, x, y, size, o = {}) {
  const rot = o.rot || 0;
  const sx = o.sx || 1;
  const sy = o.sy || 1;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const tf = (p) => {
    const dx = ((p[0] - 50) / 100) * size * sx;
    const dy = ((p[1] - 50) / 100) * size * sy;
    return [x + dx * c - dy * s, y + dx * s + dy * c];
  };
  const lw = clamp(size * 0.03, 1.6, 4.6) * (o.lw || 1);
  const boil = o.boil || 0;
  const seed0 = o.seed || 1;
  let k = 0;
  return {
    tf,
    lw,
    size,
    boil,
    path(ctrl, p = {}) {
      k += 1;
      return draw(ctx, ctrl, {
        tf,
        closed: p.closed,
        fill: p.fill,
        stroke: p.stroke,
        width: lw * (p.w || 1),
        seed: seed0 * 13 + k,
        boil,
        amp: (p.amp ?? 1) * clamp(size / 140, 0.45, 1.4),
        smooth: p.smooth,
        color: p.color,
      });
    },
    blob(cx, cy, rx, ry, p = {}) {
      return this.path(ellipseCtrl(cx, cy, rx, ry, p.count || 9), { ...p, closed: true });
    },
    dot(px, py, r, color = INK) {
      const q = tf([px, py]);
      k += 1;
      inkDot(ctx, q[0], q[1], Math.max(1.3, (r / 100) * size), seed0 * 7 + k, boil, color);
    },
    hatch(poly, p = {}) {
      k += 1;
      hatch(ctx, poly, { gap: Math.max(3.2, size * 0.035), width: lw * 0.42, seed: seed0 + k, boil, ...p });
    },
  };
}

function smile(P, x, y, w, depth = 4) {
  P.path([[x - w, y], [x, y + depth], [x + w, y]], { w: 0.75 });
}

// ---------- the six fortune doodles ----------

export function winner(ctx, x, y, size, o = {}) {
  const P = pen(ctx, x, y, size, o);
  // legs in a wide lunge
  P.path([[54, 62], [66, 72], [80, 80], [86, 84], [93, 92, 1], [96, 85], [89, 78], [74, 66], [62, 58]], { closed: true, fill: WHITE });
  P.path([[39, 62], [30, 72], [23, 80], [21, 88], [13, 90], [12, 96, 1], [29, 96, 1], [31, 88], [37, 79], [50, 66]], { closed: true, fill: WHITE });
  // hands
  P.blob(27, 10, 4.2, 5.5, { fill: WHITE, w: 0.8 });
  P.blob(73, 10, 4.2, 5.5, { fill: WHITE, w: 0.8 });
  // black sweater with both arms raised
  P.path([
    [36, 67, 1], [35, 52], [32, 38], [25, 22], [22, 14], [31, 13], [37, 24], [44, 32],
    [56, 32], [63, 24], [69, 13], [78, 14], [75, 22], [68, 38], [65, 52], [64, 67, 1],
  ], { closed: true, fill: INK });
  // head
  P.blob(50, 35, 14, 12, { fill: WHITE, count: 10 });
  for (let i = 0; i < 6; i += 1) P.path([[41.5 + i * 3.4, 25.5], [42 + i * 3.4, 29.5]], { w: 0.6, amp: 0.3 });
  P.dot(44.5, 36, 1.4);
  P.dot(55.5, 36, 1.4);
  P.path([[47.5, 41], [52.5, 41.5]], { w: 0.6, amp: 0.2 });
}

export function star(ctx, x, y, size, o = {}) {
  const P = pen(ctx, x, y, size, o);
  const r = seeded(9);
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5 + (r() - 0.5) * 0.12;
    const rad = i % 2 === 0 ? 42 + r() * 6 : 18 + r() * 3;
    pts.push([50 + Math.cos(a) * rad, 54 + Math.sin(a) * rad, 1]);
  }
  P.path(pts, { closed: true, fill: o.fill || WHITE, smooth: false });
  P.dot(44, 52, 1.6);
  P.dot(56, 52, 1.6);
  P.path([[44, 58], [47, 63], [53, 63], [56, 58]], { closed: true, fill: INK, w: 0.7 });
  // motion flicks
  P.path([[10, 22], [18, 26]], { w: 0.7 });
  P.path([[8, 30], [15, 32]], { w: 0.7 });
}

export function cat(ctx, x, y, size, o = {}) {
  const P = pen(ctx, x, y, size, o);
  P.path([[70, 88], [84, 86], [90, 74], [86, 64], [80, 66], [83, 74], [78, 80], [68, 80]], { closed: true, fill: WHITE });
  P.path([[33, 46], [28, 62], [26, 80], [28, 93, 1], [72, 93, 1], [74, 80], [72, 62], [67, 46]], { closed: true, fill: WHITE });
  P.path([[42, 93], [42, 80]], { w: 0.8 });
  P.path([[58, 93], [58, 80]], { w: 0.8 });
  P.path([[26, 38], [24, 26], [28, 7, 1], [39, 19], [50, 17], [61, 19], [72, 7, 1], [76, 26], [74, 38], [66, 48], [50, 51], [34, 48]], { closed: true, fill: WHITE });
  P.dot(41, 31, 1.7);
  P.dot(59, 31, 1.7);
  P.path([[45, 39], [47.5, 42], [50, 39.5], [52.5, 42], [55, 39]], { w: 0.65, amp: 0.3 });
  P.path([[16, 33], [34, 36]], { w: 0.55 });
  P.path([[17, 40], [34, 39.5]], { w: 0.55 });
  P.path([[84, 33], [66, 36]], { w: 0.55 });
  P.path([[83, 40], [66, 39.5]], { w: 0.55 });
}

export function trophy(ctx, x, y, size, o = {}) {
  const P = pen(ctx, x, y, size, o);
  P.path([[29, 20], [15, 19], [13, 31], [21, 42], [33, 46]], { w: 1 });
  P.path([[71, 20], [85, 19], [87, 31], [79, 42], [67, 46]], { w: 1 });
  P.path([[44, 56, 1], [56, 56, 1], [57, 71, 1], [43, 71, 1]], { closed: true, fill: WHITE, smooth: false });
  P.path([[31, 71, 1], [69, 71, 1], [71, 88, 1], [29, 88, 1]], { closed: true, fill: INK, smooth: false });
  P.path([[25, 13, 1], [75, 13, 1], [73, 32], [65, 49], [55, 57], [45, 57], [35, 49], [27, 32]], { closed: true, fill: o.fill || WHITE });
  P.dot(42, 30, 1.6);
  P.dot(58, 30, 1.6);
  smile(P, 50, 37, 6, 5);
  P.path([[84, 4], [84, 12]], { w: 0.7 });
  P.path([[80, 8], [88, 8]], { w: 0.7 });
  P.path([[12, 52], [12, 58]], { w: 0.6 });
  P.path([[9, 55], [15, 55]], { w: 0.6 });
}

export function ghost(ctx, x, y, size, o = {}) {
  const P = pen(ctx, x, y, size, o);
  P.path([
    [50, 10], [66, 13], [75, 28], [77, 44], [90, 40], [95, 46], [80, 58], [80, 74], [88, 88],
    [74, 86], [64, 91], [54, 84], [44, 91], [34, 85], [22, 88], [25, 72], [22, 58], [6, 50],
    [8, 43], [23, 45], [24, 28], [34, 14],
  ], { closed: true, fill: WHITE });
  P.dot(42, 34, 1.7);
  P.dot(57, 34, 1.7);
  P.blob(49.5, 45, 3.6, 4.6, { fill: INK, w: 0.6 });
}

export function clover(ctx, x, y, size, o = {}) {
  const P = pen(ctx, x, y, size, o);
  P.path([[50, 60], [53, 78], [62, 96]], { w: 1.1 });
  const leaf = (cx, cy, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const pts = [[0, 6, 1], [-15, -3], [-19, -18], [-9, -27], [0, -20, 1], [9, -27], [19, -18], [15, -3]];
    P.path(pts.map(([px, py, k]) => [cx + px * c - py * s, cy + px * s + py * c, k]), { closed: true, fill: o.fill || WHITE });
  };
  leaf(50, 38, 0);
  leaf(56, 44, Math.PI / 2);
  leaf(50, 50, Math.PI);
  leaf(44, 44, -Math.PI / 2);
  P.blob(50, 44, 9, 8.5, { fill: WHITE, w: 0.8 });
  P.dot(47, 43, 1.3);
  P.dot(53, 43, 1.3);
  P.path([[48, 47], [52, 47]], { w: 0.5, amp: 0.2 });
}

export const DOODLE_FNS = { winner, star, cat, trophy, ghost, clover };

export function doodle(ctx, name, x, y, size, o) {
  (DOODLE_FNS[name] || star)(ctx, x, y, size, o);
}

// ---------- props ----------

// Cookie silhouette in local 0..100 space (used for hit tests and for splitting).
export const COOKIE_OUTLINE = [
  [4, 68, 1], [9, 46], [22, 30], [38, 22], [52, 21], [66, 24], [80, 33], [91, 48], [96, 68, 1],
  [80, 63], [64, 65], [55, 77, 1], [45, 77, 1], [36, 65], [20, 63],
];

export function cookie(ctx, x, y, size, o = {}) {
  const P = pen(ctx, x, y, size, o);
  const base = o.golden ? ACCENT.gold : ACCENT.cookie;
  P.path(COOKIE_OUTLINE, { closed: true, fill: base, w: 1.05 });
  // the folded half, shaded
  const shade = P.path([[55, 76, 1], [64, 65], [80, 63], [96, 68, 1], [88, 52], [74, 40], [60, 38], [54, 50], [53, 64]], { closed: true, fill: ACCENT.cookieDeep, stroke: false });
  P.hatch(shade, { angle: -0.55 });
  P.path([[56, 24], [60, 36], [54, 52], [53, 64], [55, 76]], { w: 0.85 });
  P.path([[60, 37], [74, 40], [88, 52], [96, 67]], { w: 0.75 });
  P.path([[10, 60], [22, 56]], { w: 0.5 });
  const r = seeded(4);
  for (let i = 0; i < 6; i += 1) {
    const sx = 14 + r() * 36;
    const sy = 32 + r() * 22;
    if (Math.hypot(sx - 32, sy - 48) < 12) continue;
    P.path([[sx, sy], [sx + 2.5, sy + 0.4]], { w: 0.5, amp: 0.1 });
  }
  if (o.slipTip) {
    P.path([[47, 72, 1], [55, 71, 1], [57, 86, 1], [49, 87, 1]], { closed: true, fill: WHITE, w: 0.8, smooth: false });
  }
  const face = o.face || 'sleep';
  if (face === 'sleep') {
    P.path([[21, 42], [24.5, 45.5], [28, 42]], { w: 0.75 });
    P.path([[36, 42], [39.5, 45.5], [43, 42]], { w: 0.75 });
    P.path([[30, 52], [34, 52]], { w: 0.6 });
  } else if (face === 'worried') {
    P.dot(24.5, 43, 1.8);
    P.dot(39.5, 43, 1.8);
    P.path([[19, 36], [27, 38]], { w: 0.6 });
    P.path([[45, 36], [37, 38]], { w: 0.6 });
    P.blob(32, 52, 2.6, 3.3, { fill: INK, w: 0.5 });
  } else if (face === 'happy') {
    P.dot(24.5, 43, 1.8);
    P.dot(39.5, 43, 1.8);
    P.path([[27, 49], [30, 54], [34, 54], [37, 49]], { closed: true, fill: INK, w: 0.6 });
  }
}

// Wrapper packet drawn into a canvas of w x h (with transparent margins).
export function packet(ctx, w, h, o = {}) {
  const tier = o.tier || 'common';
  const dark = tier === 'fresh';
  const body = dark ? INK : WHITE;
  const line = dark ? WHITE : INK;
  const mx = w * 0.04;
  const my = h * 0.08;
  const left = mx;
  const right = w - mx;
  const top = my;
  const bottom = h - my;
  const teeth = 9;
  const ctrl = [];
  ctrl.push([left + w * 0.06, top, 1]);
  ctrl.push([right - w * 0.06, top, 1]);
  for (let i = 0; i <= teeth; i += 1) {
    const yy = top + ((bottom - top) * i) / teeth;
    ctrl.push([i % 2 === 0 ? right - w * 0.035 : right, yy, 1]);
  }
  ctrl.push([right - w * 0.06, bottom, 1]);
  ctrl.push([left + w * 0.06, bottom, 1]);
  for (let i = teeth; i >= 0; i -= 1) {
    const yy = top + ((bottom - top) * i) / teeth;
    ctrl.push([i % 2 === 0 ? left + w * 0.035 : left, yy, 1]);
  }
  const lw = clamp(w * 0.009, 2.2, 4.2);
  const boil = o.boil || 0;
  draw(ctx, ctrl, { closed: true, fill: body, color: line, width: lw, seed: 3, boil, smooth: false, amp: 1.2 });
  // crimp ticks
  for (const sx of [left + w * 0.075, right - w * 0.075]) {
    draw(ctx, [[sx, top + 6], [sx + 1, bottom - 6]], { color: line, width: lw * 0.55, seed: sx, boil });
    for (let i = 0; i < 6; i += 1) {
      const yy = top + ((bottom - top) * (i + 0.5)) / 6;
      const dir = sx < w / 2 ? -1 : 1;
      draw(ctx, [[sx + dir * 3, yy], [sx + dir * w * 0.03, yy + 2]], { color: line, width: lw * 0.45, seed: sx + i, boil, amp: 0.3 });
    }
  }
  // inner label frame
  const lx0 = w * 0.17;
  const lx1 = w * 0.83;
  const ly0 = h * 0.24;
  const ly1 = h * 0.76;
  draw(ctx, [[lx0, ly0, 1], [lx1, ly0, 1], [lx1, ly1, 1], [lx0, ly1, 1]], { closed: true, color: line, width: lw * 0.6, seed: 8, boil, smooth: false, amp: 0.9 });
  // little cookie mascot on the label
  const cs = h * 0.5;
  cookie(ctx, w * 0.33, h * 0.52, cs, { boil, face: 'sleep', seed: 2, golden: tier === 'golden', lw: 0.9 });
  // wordmark
  ctx.save();
  ctx.fillStyle = line;
  ctx.font = `${Math.round(h * 0.2)}px "Gochi Hand", "Comic Sans MS", cursive`;
  ctx.textBaseline = 'middle';
  ctx.translate(w * 0.5, h * 0.5);
  ctx.rotate(-0.04);
  ctx.fillText('tear up', 0, 0);
  ctx.restore();
  // dotted tear guide
  ctx.save();
  ctx.strokeStyle = line;
  ctx.lineWidth = lw * 0.45;
  ctx.setLineDash([lw * 1.4, lw * 2.2]);
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.67);
  ctx.lineTo(w * 0.78, h * 0.67);
  ctx.stroke();
  ctx.restore();
  if (tier === 'golden') {
    sticker(ctx, w * 0.84, h * 0.22, h * 0.32, boil, ACCENT.gold);
  }
  if (tier === 'fresh') {
    stamp(ctx, w * 0.84, h * 0.2, h * 0.3, boil);
  }
}

export function sticker(ctx, x, y, size, boil, color) {
  draw(ctx, ellipseCtrl(x, y, size / 2, size / 2, 10), { closed: true, fill: color, width: clamp(size * 0.05, 1.6, 3.4), seed: 71, boil });
  const P = pen(ctx, x, y, size * 0.62, { boil, seed: 5, lw: 0.8 });
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? 44 : 19;
    pts.push([50 + Math.cos(a) * rad, 52 + Math.sin(a) * rad, 1]);
  }
  P.path(pts, { closed: true, fill: WHITE, smooth: false });
}

export function stamp(ctx, x, y, size, boil) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.22);
  draw(ctx, ellipseCtrl(0, 0, size * 0.62, size * 0.42, 11), { closed: true, color: ACCENT.red, width: clamp(size * 0.06, 2, 3.6), seed: 91, boil });
  ctx.fillStyle = ACCENT.red;
  ctx.font = `${Math.round(size * 0.36)}px "Gochi Hand", "Comic Sans MS", cursive`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FRESH', 0, 1);
  ctx.restore();
}

export function bowl(ctx, x, y, size, o = {}) {
  const P = pen(ctx, x, y, size, o);
  const boil = o.boil || 0;
  // packets peeking out of the bowl
  const r = seeded(12);
  const peeks = [[24, 38, -0.5], [40, 30, -0.15], [58, 31, 0.2], [74, 39, 0.55], [49, 40, 0.05]];
  for (const [px, py, rot] of peeks) {
    const q = P.tf([px, py]);
    const pw = size * 0.3;
    const ph = pw * 0.44;
    ctx.save();
    ctx.translate(q[0], q[1]);
    ctx.rotate(rot + (o.shake || 0) * (r() - 0.5) * 0.6);
    ctx.translate(-pw / 2, -ph / 2);
    miniPacket(ctx, pw, ph, boil, r() * 50);
    ctx.restore();
  }
  // bowl body
  const bodyPts = P.path([[8, 46, 1], [92, 46, 1], [88, 62], [78, 78], [62, 87], [38, 87], [22, 78], [12, 62]], { closed: true, fill: WHITE, w: 1.15 });
  // checker band
  ctx.save();
  const band = P.path([[11, 54, 1], [89, 54, 1], [85, 66, 1], [15, 66, 1]], { closed: true, stroke: false, smooth: false });
  ctx.beginPath();
  band.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
  ctx.clip();
  const cell = size * 0.06;
  const a = P.tf([8, 54]);
  ctx.fillStyle = ACCENT.blue;
  for (let i = 0; i < 20; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      if ((i + j) % 2 === 0) ctx.fillRect(a[0] + i * cell, a[1] + j * cell, cell, cell);
    }
  }
  ctx.restore();
  P.path([[11, 54], [89, 54]], { w: 0.7 });
  P.path([[15, 66], [85, 66]], { w: 0.7 });
  // face
  P.dot(42, 74, 1.4);
  P.dot(58, 74, 1.4);
  smile(P, 50, 78, 4, 3);
  // rim
  P.path(ellipseCtrl(50, 46, 42, 5, 12), { closed: true, w: 1.05 });
  // foot
  P.path([[38, 87], [36, 92, 1], [64, 92, 1], [62, 87]], { w: 1 });
  return bodyPts;
}

function miniPacket(ctx, w, h, boil, seed) {
  const lw = clamp(w * 0.03, 1.6, 3);
  const ctrl = [];
  const teeth = 5;
  ctrl.push([w * 0.08, 0, 1], [w * 0.92, 0, 1]);
  for (let i = 0; i <= teeth; i += 1) ctrl.push([i % 2 ? w : w * 0.95, (h * i) / teeth, 1]);
  ctrl.push([w * 0.92, h, 1], [w * 0.08, h, 1]);
  for (let i = teeth; i >= 0; i -= 1) ctrl.push([i % 2 ? 0 : w * 0.05, (h * i) / teeth, 1]);
  draw(ctx, ctrl, { closed: true, fill: WHITE, width: lw, seed: seed + 1, boil, smooth: false, amp: 0.6 });
  draw(ctx, [[w * 0.22, h * 0.3, 1], [w * 0.78, h * 0.3, 1], [w * 0.78, h * 0.7, 1], [w * 0.22, h * 0.7, 1]], { closed: true, width: lw * 0.6, seed: seed + 2, boil, smooth: false, amp: 0.4 });
}

export function crumb(ctx, c, boil) {
  const r = seeded(c.seed);
  const pts = [];
  const n = 5 + Math.floor(r() * 3);
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const rad = c.size * (0.6 + r() * 0.5);
    pts.push([Math.cos(a) * rad, Math.sin(a) * rad, r() < 0.4 ? 1 : 0]);
  }
  const ca = Math.cos(c.rot);
  const sa = Math.sin(c.rot);
  draw(ctx, pts, {
    tf: (p) => [c.x + p[0] * ca - p[1] * sa, c.y + p[0] * sa + p[1] * ca],
    closed: true,
    fill: c.color || ACCENT.cookie,
    width: clamp(c.size * 0.22, 1.2, 2.4),
    seed: c.seed,
    boil,
    amp: 0.3,
  });
}

export function burstStar(ctx, s, boil) {
  ctx.save();
  ctx.globalAlpha = s.alpha;
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? s.size : s.size * 0.45;
    pts.push([Math.cos(a) * rad, Math.sin(a) * rad, 1]);
  }
  const ca = Math.cos(s.rot);
  const sa = Math.sin(s.rot);
  draw(ctx, pts, {
    tf: (p) => [s.x + p[0] * ca - p[1] * sa, s.y + p[0] * sa + p[1] * ca],
    closed: true,
    fill: s.fill,
    width: clamp(s.size * 0.12, 1.4, 2.8),
    seed: s.seed,
    boil,
    smooth: false,
    amp: 0.4,
  });
  if (s.face) {
    inkDot(ctx, s.x - s.size * 0.18, s.y, Math.max(1, s.size * 0.06), s.seed, boil);
    inkDot(ctx, s.x + s.size * 0.18, s.y, Math.max(1, s.size * 0.06), s.seed + 1, boil);
  }
  ctx.restore();
}

// Small UI glyphs.
export function eyeIcon(ctx, x, y, size, boil) {
  const P = pen(ctx, x, y, size, { boil, seed: 31, lw: 0.9 });
  P.path([[10, 50], [30, 32], [50, 27], [70, 32], [90, 50], [70, 68], [50, 73], [30, 68]], { closed: true, fill: WHITE });
  P.dot(50, 50, 9);
}

export function handIcon(ctx, x, y, size, boil, active) {
  const P = pen(ctx, x, y, size, { boil, seed: 41, lw: 0.9 });
  P.path([[30, 92], [26, 64], [18, 48], [22, 42], [32, 52], [34, 22], [42, 20], [44, 46], [46, 14], [54, 14], [56, 46], [58, 20], [66, 22], [66, 48], [70, 34], [78, 36], [76, 64], [68, 92]], { closed: true, fill: active ? ACCENT.yellow : WHITE });
}

export function flagIcon(ctx, x, y, size, boil, active) {
  const P = pen(ctx, x, y, size, { boil, seed: 51, lw: 0.9 });
  P.path([[28, 92], [28, 12]], { w: 1 });
  P.path([[28, 14], [52, 10], [62, 18], [80, 16], [76, 36], [80, 52], [60, 54], [50, 46], [28, 50]], { closed: true, fill: active ? ACCENT.red : WHITE });
}

export function arrow(ctx, from, to, boil, seed = 61, bend = 0.25) {
  const mx = (from[0] + to[0]) / 2;
  const my = (from[1] + to[1]) / 2;
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const ctrl = [from, [mx - dy * bend, my + dx * bend], to];
  const len = Math.hypot(dx, dy);
  draw(ctx, ctrl, { width: 2.2, seed, boil, amp: 0.6 });
  const a = Math.atan2(to[1] - ctrl[1][1], to[0] - ctrl[1][0]);
  const head = Math.min(14, len * 0.25);
  draw(ctx, [[to[0] - Math.cos(a - 0.5) * head, to[1] - Math.sin(a - 0.5) * head], to, [to[0] - Math.cos(a + 0.5) * head, to[1] - Math.sin(a + 0.5) * head]], { width: 2.2, seed: seed + 1, boil, amp: 0.3, smooth: false });
}
