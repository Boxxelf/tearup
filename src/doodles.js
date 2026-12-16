// Drawings in the pen-and-ink cookie style: thin wobbly lines, scribbled ground shadows,
// emphasis ticks, sparkles. Everything boils (redraws with new wobble a few times a second).
import { ACCENT, INK, WHITE, clamp, draw, ellipseCtrl, hatch, inkDot, seeded, tracePts } from './ink.js';

export const DOODLES = ['wow', 'love', 'sing', 'zen', 'peek', 'sleepy'];
const LEGACY = { winner: 'sing', star: 'wow', cat: 'peek', trophy: 'love', ghost: 'sleepy', clover: 'zen' };
export const poseName = (name) => LEGACY[name] || (DOODLES.includes(name) ? name : 'wow');

export function pen(ctx, x, y, size, o = {}) {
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
  const lw = clamp(size * 0.019, 1.3, 3.2) * (o.lw || 1);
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
        amp: (p.amp ?? 1) * clamp(size / 160, 0.35, 1.2),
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
      inkDot(ctx, q[0], q[1], Math.max(0.9, (r / 100) * size), seed0 * 7 + k, boil, color);
    },
    shadow(cx, cy, rx, ry) {
      k += 1;
      const r = seeded(seed0 * 3 + k + boil * 0.31);
      const rows = 9;
      ctx.save();
      ctx.strokeStyle = INK;
      ctx.lineCap = 'round';
      for (let i = 0; i < rows; i += 1) {
        const f = (i / (rows - 1)) * 2 - 1;
        const half = rx * Math.sqrt(Math.max(0, 1 - f * f)) * (0.85 + r() * 0.25);
        const yy = cy + f * ry;
        const a = tf([cx - half, yy + (r() - 0.5) * ry * 0.3]);
        const b = tf([cx + half, yy + (r() - 0.5) * ry * 0.3]);
        const m = tf([cx + (r() - 0.5) * rx * 0.3, yy + (r() - 0.5) * ry * 0.5]);
        ctx.lineWidth = lw * (0.55 + (1 - Math.abs(f)) * 0.5);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.quadraticCurveTo(m[0], m[1], b[0], b[1]);
        ctx.stroke();
      }
      ctx.restore();
    },
    ticks(cx, cy, scale = 1, angle = -0.4) {
      const flick = boil % 2 === 0 ? 1 : 0.85;
      for (let i = -1; i <= 1; i += 1) {
        const a = angle + i * 0.45;
        const r0 = 4 * scale;
        const r1 = (9 + (i === 0 ? 2 : 0)) * scale * flick;
        this.path([[cx + Math.sin(a) * r0, cy - Math.cos(a) * r0], [cx + Math.sin(a) * r1, cy - Math.cos(a) * r1]], { w: 0.8, amp: 0.2 });
      }
    },
    sparkle(cx, cy, r, fill = null) {
      const pts = [];
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4 - Math.PI / 2;
        const rad = i % 2 === 0 ? r : r * 0.3;
        pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, i % 2 === 0 ? 1 : 0]);
      }
      this.path(pts, { closed: true, fill, w: 0.75, amp: 0.2 });
    },
    heart(cx, cy, s, fill = ACCENT.heart) {
      this.path([
        [cx, cy + s * 0.9, 1], [cx - s, cy - s * 0.05], [cx - s * 0.92, cy - s * 0.72], [cx - s * 0.45, cy - s * 0.95],
        [cx, cy - s * 0.45, 1], [cx + s * 0.45, cy - s * 0.95], [cx + s * 0.92, cy - s * 0.72], [cx + s, cy - s * 0.05],
      ], { closed: true, fill, w: 0.9 });
    },
  };
}

// ---------- the cookie character ----------

export const BODY = [
  [50, 25, 1], [54, 16], [60, 11.5], [67, 12.5], [74, 19], [81, 32], [88, 49], [95, 65], [96.5, 73], [91, 79],
  [80, 78.5], [68, 74], [58, 69.5], [50, 68], [42, 69.5], [32, 74], [20, 78.5], [9, 79], [3.5, 73], [5, 65],
  [12, 49], [19, 32], [26, 19], [33, 12.5], [40, 11.5], [46, 16],
];

const SPECKS = [
  [18, 50], [13, 62], [23, 42], [20, 58], [10, 70], [26, 66], [17, 73], [29, 52], [26, 33], [32, 24], [33, 72],
];

const POSES = {
  wow: { legs: 'sit', arms: 'mouth', eyes: 'googly', mouth: 'smile', look: [0.15, -0.55], fx: 'ticks', slip: 'side' },
  love: { legs: 'stand', arms: 'heart', eyes: 'googly', mouth: 'smile', look: [0.1, -0.85], fx: 'heart', slip: 'side' },
  sing: { legs: 'pants', arms: 'sing', eyes: 'happy', mouth: 'open', fx: 'sparkles', slip: 'ribbon' },
  zen: { legs: 'cross', arms: 'zen', eyes: 'calm', mouth: 'smile', fx: 'ticks', slip: 'left' },
  peek: { legs: 'none', arms: 'ledge', eyes: 'side', mouth: 'smirk', look: [0.9, 0.1], fx: 'ticks', slip: 'left' },
  sleepy: { legs: 'sit', arms: 'down', eyes: 'sleep', mouth: 'o', fx: 'zzz', slip: 'side' },
  nervous: { legs: 'stand', arms: 'clutch', eyes: 'googly', mouth: 'wavy', look: [0, 0], fx: 'sweat', slip: 'side', brows: true },
  idle: { legs: 'stand', arms: 'down', eyes: 'googly', mouth: 'smile', look: [0, 0], fx: null, slip: 'side' },
  split: { legs: 'none', arms: 'none', eyes: 'googly', mouth: 'o', look: [0, 0], fx: null, slip: 'none', inward: true },
  bowl: { legs: 'none', arms: 'none', eyes: 'googly', mouth: 'smile', look: [0, 0], fx: null, slip: 'none' },
  bowlo: { legs: 'none', arms: 'none', eyes: 'googly', mouth: 'o', look: [0, 0], fx: null, slip: 'none', brows: true },
};

// (x, y) is the center of a 100 x 100 box. Feet sit near y = 92.
export function cookieGuy(ctx, x, y, size, o = {}) {
  const pose = POSES[o.pose] || POSES.idle;
  const t = o.t || 0;
  const phase = o.phase ?? (o.seed || 1) * 1.7;
  const breathe = o.still ? 0 : Math.sin(t * 2.4 + phase) * 0.025;
  const sy = (1 + breathe) * (o.sy || 1);
  const sx = (1 - breathe * 0.6) * (o.sx || 1);
  const P = pen(ctx, x, y + (1 - sy) * size * 0.4, size, { ...o, sx, sy });
  const cookieFill = o.golden ? ACCENT.gold : ACCENT.cookie;
  const blink = !o.still && ((t * 0.55 + phase * 0.13) % 3.4) < 0.13;
  const look = o.look || pose.look || [0, 0];

  if (pose.legs !== 'none' && o.shadow !== false) P.shadow(50, 95, 30, 2.6);

  // legs (behind the body)
  if (pose.legs === 'stand') {
    P.path([[40, 72], [39, 87], [45, 87], [46, 71]], { closed: true, fill: WHITE });
    P.path([[54, 71], [55, 87], [61, 87], [60, 72]], { closed: true, fill: WHITE });
    P.blob(40, 89.5, 6.5, 3.6, { fill: WHITE });
    P.blob(60, 89.5, 6.5, 3.6, { fill: WHITE });
  } else if (pose.legs === 'pants') {
    // straight black trousers, a short inseam, white shoes turned out
    P.path([
      [38, 62, 1], [62, 62, 1], [62.5, 88, 1], [53.5, 88, 1], [52.6, 75], [50, 73, 1], [47.4, 75], [46.5, 88, 1], [37.5, 88, 1],
    ], { closed: true, fill: INK, smooth: false });
    P.blob(40.5, 90.5, 6.2, 3, { fill: WHITE, w: 0.85 });
    P.blob(59.5, 90.5, 6.2, 3, { fill: WHITE, w: 0.85 });
  }

  // fortune slip behind the body
  if (pose.slip === 'side') {
    P.path([[72, 52, 1], [96, 44, 1], [98, 55, 1], [74, 62, 1]], { closed: true, fill: WHITE, smooth: false, w: 0.9 });
  } else if (pose.slip === 'left') {
    P.path([[28, 52, 1], [4, 46, 1], [2, 57, 1], [26, 62, 1]], { closed: true, fill: WHITE, smooth: false, w: 0.9 });
  } else if (pose.slip === 'ribbon') {
    const top = [];
    const bot = [];
    for (let k = 0; k <= 7; k += 1) {
      const px = 62 + k * 7.5;
      const py = 36 - k * 4.2 + Math.sin(t * 3.4 - k * 1.1) * 5;
      top.push([px, py - 4.2]);
      bot.push([px, py + 4.2]);
    }
    P.path(top.concat(bot.reverse()), { closed: true, fill: WHITE, w: 0.85 });
  }

  // body, clipped above the ledge when peeking
  ctx.save();
  if (pose.legs === 'none' && o.pose === 'peek') {
    const a = P.tf([-40, -40]);
    const b = P.tf([140, 66]);
    ctx.beginPath();
    ctx.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    ctx.clip();
  }
  P.path(BODY, { closed: true, fill: cookieFill });
  P.path([[50, 25], [49.4, 31], [50, 36]], { w: 0.8 });
  for (const [sx0, sy0] of SPECKS) {
    P.dot(sx0, sy0, 0.75);
    P.dot(100 - sx0, sy0 + 0.6, 0.75);
  }

  // face
  const ex = 41.5;
  const ey = 43;
  const eyeR = 7.2;
  if (pose.eyes === 'googly' || pose.eyes === 'side') {
    if (blink) {
      P.path([[ex - 6, ey + 1], [ex, ey + 3.5], [ex + 6, ey + 1]], { w: 0.9 });
      P.path([[100 - ex - 6, ey + 1], [100 - ex, ey + 3.5], [100 - ex + 6, ey + 1]], { w: 0.9 });
    } else {
      const lx = clamp(look[0], -1, 1) * 2.8;
      const ly = clamp(look[1], -1, 1) * 2.8;
      const lids = pose.eyes === 'side';
      for (const [cx, inward] of [[ex, 1], [100 - ex, -1]]) {
        P.blob(cx, ey, eyeR, eyeR * (lids ? 0.8 : 1), { fill: WHITE, w: 0.95, count: 10 });
        const ix = pose.inward ? inward * 2.6 : lx;
        P.dot(cx + ix, ey + (pose.inward ? 0.5 : ly), 3.6);
        if (lids) P.path([[cx - eyeR, ey - 2], [cx + eyeR, ey - 2.5]], { w: 0.9 });
      }
    }
  } else if (pose.eyes === 'happy') {
    P.path([[ex - 5, ey + 2], [ex, ey - 3], [ex + 5, ey + 2]], { w: 0.95 });
    P.path([[100 - ex - 5, ey + 2], [100 - ex, ey - 3], [100 - ex + 5, ey + 2]], { w: 0.95 });
  } else if (pose.eyes === 'calm' || pose.eyes === 'sleep') {
    const d = pose.eyes === 'sleep' ? 2.5 : 3.5;
    P.path([[ex - 5, ey], [ex, ey + d], [ex + 5, ey]], { w: 0.95 });
    P.path([[100 - ex - 5, ey], [100 - ex, ey + d], [100 - ex + 5, ey]], { w: 0.95 });
  }
  if (pose.brows) {
    P.path([[ex - 6, ey - 11], [ex + 4, ey - 8.5]], { w: 0.85 });
    P.path([[100 - ex + 6, ey - 11], [100 - ex - 4, ey - 8.5]], { w: 0.85 });
  }
  const my = 53.5;
  if (pose.mouth === 'smile') P.path([[47.5, my], [50, my + 2.4], [52.5, my]], { w: 0.85 });
  else if (pose.mouth === 'smirk') P.path([[49, my], [52, my + 1.6], [55, my - 0.6]], { w: 0.85 });
  else if (pose.mouth === 'o') P.blob(50, my + 0.5, 1.8, 2.3, { fill: INK, w: 0.6 });
  else if (pose.mouth === 'open') {
    const open = 1 + Math.sin(t * 5) * 0.18;
    P.blob(50, my + 1, 3.4, 4.6 * open, { fill: INK, w: 0.6 });
  } else if (pose.mouth === 'wavy') P.path([[46, my + 1], [48, my - 0.6], [50, my + 1], [52, my - 0.6], [54, my + 1]], { w: 0.8, amp: 0.2 });
  ctx.restore();

  // arms and hands (in front)
  const hand = (hx, hy, r = 4.2) => P.blob(hx, hy, r, r * 0.9, { fill: WHITE, w: 0.9 });
  const arm = (pts, wid = 2.6) => {
    const left = [];
    const right = [];
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      left.push([p[0] - (dy / l) * wid, p[1] + (dx / l) * wid]);
      right.push([p[0] + (dy / l) * wid, p[1] - (dx / l) * wid]);
    });
    P.path(left.concat(right.reverse()), { closed: true, fill: ACCENT.cookie, w: 0.85 });
  };
  if (pose.arms === 'mouth') {
    hand(45.5, 61.5, 4.4);
    hand(54.5, 61.5, 4.4);
    P.path([[44, 60], [46, 62.5]], { w: 0.6, amp: 0.1 });
    P.path([[56, 60], [54, 62.5]], { w: 0.6, amp: 0.1 });
  } else if (pose.arms === 'heart') {
    P.heart(50, 63, 8 * (1 + Math.sin(t * 6) * 0.06), INK);
    hand(41, 64);
    hand(59, 64);
  } else if (pose.arms === 'sing') {
    const wave = Math.sin(t * 3.2) * 0.25;
    const sxp = 16;
    const syp = 50;
    const hx = sxp - Math.cos(0.7 + wave) * 15;
    const hy = syp - Math.sin(0.7 + wave) * 15;
    arm([[sxp + 4, syp + 4], [sxp - 2, syp - 2], [hx, hy]]);
    hand(hx, hy, 4.6);
    arm([[78, 60], [70, 66], [60, 63]]);
    hand(59, 62);
  } else if (pose.arms === 'zen') {
    arm([[20, 64], [15, 72], [14, 79]]);
    arm([[80, 64], [85, 72], [86, 79]]);
    P.blob(14, 81, 3.4, 3.4, { w: 0.9 });
    P.blob(86, 81, 3.4, 3.4, { w: 0.9 });
  } else if (pose.arms === 'ledge') {
    hand(36, 64.5, 4.6);
    hand(64, 64.5, 4.6);
    P.path([[2, 67], [98, 67.5]], { w: 1.1 });
  } else if (pose.arms === 'clutch') {
    const j = Math.sin(t * 30) * 0.5;
    hand(40 + j, 64);
    hand(60 - j, 64);
  } else if (pose.arms === 'down') {
    hand(13, 76);
    hand(87, 76);
  }

  // legs in front
  if (pose.legs === 'sit') {
    P.blob(42, 83, 7.5, 9, { fill: WHITE });
    P.blob(58, 83, 7.5, 9, { fill: WHITE });
  } else if (pose.legs === 'cross') {
    P.path([[18, 84], [32, 77], [50, 81], [68, 77], [82, 84], [74, 93], [50, 89], [26, 93]], { closed: true, fill: WHITE });
    P.path([[34, 80], [55, 90]], { w: 0.8 });
    P.path([[66, 80], [46, 89]], { w: 0.8 });
  }

  // little extras
  if (o.fx === false) return;
  if (pose.fx === 'ticks') P.ticks(76, 8, 1.1, 0.35);
  if (pose.fx === 'heart') {
    const bob = Math.sin(t * 2.6) * 2;
    P.heart(70, 2 + bob, 4.5, ACCENT.heart);
    P.ticks(30, 12, 0.9, -0.5);
  }
  if (pose.fx === 'sparkles') {
    const tw = 0.75 + Math.abs(Math.sin(t * 3)) * 0.35;
    P.sparkle(84, 14, 5 * tw);
    P.sparkle(92, 66, 3.5 * (1.8 - tw));
  }
  if (pose.fx === 'zzz') {
    for (let i = 0; i < 3; i += 1) {
      const life = (t * 0.45 + i / 3) % 1;
      const zx = 66 + life * 14 + i * 2;
      const zy = 22 - life * 22;
      const zs = 3 + life * 2.5;
      ctx.save();
      ctx.globalAlpha = Math.sin(life * Math.PI);
      P.path([[zx - zs, zy - zs, 1], [zx + zs, zy - zs, 1], [zx - zs, zy + zs, 1], [zx + zs, zy + zs, 1]], { smooth: false, w: 0.85, amp: 0.2 });
      ctx.restore();
    }
  }
  if (pose.fx === 'sweat') {
    const drip = (t * 1.2) % 1;
    P.path([[80, 20 + drip * 6, 1], [77, 26 + drip * 6], [80, 29 + drip * 6], [83, 26 + drip * 6]], { closed: true, fill: ACCENT.blue, w: 0.75 });
    P.path([[86, 30, 1], [84, 34], [86, 36], [88, 34]], { closed: true, fill: ACCENT.blue, w: 0.7 });
  }
}

export function doodle(ctx, name, x, y, size, o = {}) {
  cookieGuy(ctx, x, y, size, { ...o, pose: poseName(name) });
}

// ---------- the plastic bag ----------

export function bag(ctx, w, h, o = {}) {
  const tier = o.tier || 'common';
  const boil = o.boil || 0;
  const lw = clamp(w * 0.0065, 1.6, 2.8);
  const teeth = Math.max(10, Math.round(w / 20));
  const zig = (y0, amp, flip) => {
    const pts = [];
    for (let i = 0; i <= teeth * 2; i += 1) {
      const x0 = w * 0.06 + ((w * 0.88) * i) / (teeth * 2);
      pts.push([x0, y0 + (i % 2 === 0 ? 0 : amp * (flip ? -1 : 1)), 1]);
    }
    return pts;
  };
  const top = zig(h * 0.05, h * 0.02, false);
  const bottom = zig(h * 0.95, h * 0.02, true).reverse();
  const outline = [
    ...top,
    [w * 0.94, h * 0.16, 1], [w * 0.962, h * 0.5], [w * 0.94, h * 0.84, 1],
    ...bottom,
    [w * 0.06, h * 0.84, 1], [w * 0.038, h * 0.5], [w * 0.06, h * 0.16, 1],
  ];
  const sealColor = tier === 'golden' ? 'rgba(244, 201, 74, 0.8)' : tier === 'fresh' ? 'rgba(224, 83, 61, 0.78)' : 'rgba(150, 190, 230, 0.7)';
  const body = draw(ctx, outline, { closed: true, fill: ACCENT.plastic, stroke: false, seed: 3, boil, amp: 0.8 });
  // seal bands
  ctx.save();
  tracePts(ctx, body, true);
  ctx.clip();
  ctx.fillStyle = sealColor;
  ctx.fillRect(0, 0, w, h * 0.155);
  ctx.fillRect(0, h * 0.845, w, h * 0.2);
  ctx.restore();
  draw(ctx, outline, { closed: true, width: lw, seed: 3, boil, amp: 0.8 });
  for (const yy of [0.11, 0.135, 0.155, 0.845, 0.865, 0.89]) {
    draw(ctx, [[w * 0.06, h * yy], [w * 0.5, h * yy + 0.6], [w * 0.94, h * yy]], { width: lw * (yy === 0.155 || yy === 0.845 ? 0.9 : 0.5), seed: yy * 100, boil, amp: 0.5 });
  }
  // crinkles in the corners
  const r = seeded(17);
  const crinkle = (cx, cy, dx, dy, n) => {
    for (let i = 0; i < n; i += 1) {
      const ox = cx + (r() - 0.5) * w * 0.06;
      const oy = cy + (r() - 0.5) * h * 0.06;
      const len = 0.5 + r() * 0.6;
      draw(ctx, [[ox, oy], [ox + dx * len, oy + dy * len]], { width: lw * 0.45, seed: i + cx, boil, amp: 0.3 });
    }
  };
  crinkle(w * 0.12, h * 0.22, w * 0.08, h * 0.06, 3);
  crinkle(w * 0.86, h * 0.22, -w * 0.08, h * 0.06, 3);
  crinkle(w * 0.12, h * 0.78, w * 0.08, -h * 0.06, 3);
  crinkle(w * 0.86, h * 0.78, -w * 0.08, -h * 0.06, 3);
  crinkle(w * 0.75, h * 0.2, -w * 0.1, h * 0.02, 2);
  // glints
  const glint = (cx, cy, len, wid, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const pts = ellipseCtrl(0, 0, wid, len, 10).map(([px, py]) => [cx + px * c - py * s, cy + px * s + py * c]);
    draw(ctx, pts, { closed: true, fill: 'rgba(255,255,255,0.92)', width: lw * 0.6, seed: cx, boil, amp: 0.3 });
  };
  glint(w * 0.16, h * 0.34, h * 0.1, w * 0.022, 0.35);
  glint(w * 0.84, h * 0.68, h * 0.07, w * 0.018, 0.35);
  // tear notch on the top seal
  draw(ctx, [[w * 0.86, h * 0.04], [w * 0.875, h * 0.075], [w * 0.89, h * 0.04]], { width: lw, seed: 77, boil, amp: 0.2 });
  if (tier === 'golden') sticker(ctx, w * 0.2, h * 0.24, h * 0.13, boil, ACCENT.gold);
  if (tier === 'fresh') stamp(ctx, w * 0.78, h * 0.76, h * 0.14, boil);
}

export function sticker(ctx, x, y, size, boil, color) {
  draw(ctx, ellipseCtrl(x, y, size / 2, size / 2, 10), { closed: true, fill: color, width: clamp(size * 0.05, 1.4, 2.8), seed: 71, boil });
  const P = pen(ctx, x, y, size * 0.75, { boil, seed: 5, lw: 0.8 });
  P.sparkle(50, 50, 34, WHITE);
}

export function stamp(ctx, x, y, size, boil) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.2);
  draw(ctx, ellipseCtrl(0, 0, size * 0.75, size * 0.48, 11), { closed: true, color: ACCENT.red, width: clamp(size * 0.06, 1.6, 3), seed: 91, boil });
  ctx.fillStyle = ACCENT.red;
  ctx.font = `${Math.round(size * 0.42)}px "Gochi Hand", "Comic Sans MS", cursive`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FRESH', 0, 1);
  ctx.restore();
}

function miniBag(ctx, w, h, boil, seed) {
  const lw = clamp(w * 0.022, 1.1, 2);
  const teeth = 5;
  const pts = [];
  for (let i = 0; i <= teeth * 2; i += 1) pts.push([w * 0.06 + (w * 0.88 * i) / (teeth * 2), i % 2 ? h * 0.06 : 0, 1]);
  pts.push([w * 0.95, h * 0.5]);
  for (let i = teeth * 2; i >= 0; i -= 1) pts.push([w * 0.06 + (w * 0.88 * i) / (teeth * 2), i % 2 ? h * 0.94 : h, 1]);
  pts.push([w * 0.05, h * 0.5]);
  draw(ctx, pts, { closed: true, fill: 'rgba(255,252,246,0.9)', width: lw, seed, boil, amp: 0.4 });
  const P = pen(ctx, w / 2, h * 0.56, h * 0.62, { boil, seed: seed + 1, lw: 0.7 });
  P.path(BODY, { closed: true, fill: ACCENT.cookie, w: 0.9 });
  draw(ctx, [[w * 0.07, h * 0.14], [w * 0.93, h * 0.14]], { width: lw * 0.6, seed: seed + 2, boil, amp: 0.2 });
  draw(ctx, [[w * 0.07, h * 0.86], [w * 0.93, h * 0.86]], { width: lw * 0.6, seed: seed + 3, boil, amp: 0.2 });
}

export function bowl(ctx, x, y, size, o = {}) {
  const P = pen(ctx, x, y, size, o);
  const boil = o.boil || 0;
  P.shadow(50, 94, 34, 2.4);
  const r = seeded(12);
  const peeks = [[27, 36, -0.45], [42, 28, -0.12], [59, 29, 0.22], [73, 37, 0.5], [50, 39, 0.04]];
  for (const [px, py, rot] of peeks) {
    const q = P.tf([px, py]);
    const bw = size * 0.25;
    const bh = bw * 1.05;
    ctx.save();
    ctx.translate(q[0], q[1]);
    ctx.rotate(rot + (o.shake || 0) * (r() - 0.5) * 0.6);
    ctx.translate(-bw / 2, -bh / 2);
    miniBag(ctx, bw, bh, boil, Math.floor(r() * 50));
    ctx.restore();
  }
  if (o.inside) o.inside(P);
  P.path([[8, 47, 1], [92, 47, 1], [88, 63], [78, 78], [62, 87], [38, 87], [22, 78], [12, 63]], { closed: true, fill: WHITE, w: 1.1 });
  ctx.save();
  const band = P.path([[11, 55, 1], [89, 55, 1], [86, 64, 1], [14, 64, 1]], { closed: true, stroke: false, smooth: false });
  tracePts(ctx, band, true);
  ctx.fillStyle = ACCENT.red;
  ctx.globalAlpha = 0.85;
  ctx.fill();
  ctx.restore();
  P.path([[11, 55], [89, 55]], { w: 0.7 });
  P.path([[14, 64], [86, 64]], { w: 0.7 });
  const lx = (o.look ? o.look[0] : 0) * 1.6;
  const ly = (o.look ? o.look[1] : 0) * 1;
  if (o.blink) {
    P.path([[41.2 + lx, 73.4 + ly], [43 + lx, 74.2 + ly], [44.8 + lx, 73.4 + ly]], { w: 0.75, amp: 0.2 });
    P.path([[55.2 + lx, 73.4 + ly], [57 + lx, 74.2 + ly], [58.8 + lx, 73.4 + ly]], { w: 0.75, amp: 0.2 });
  } else {
    P.dot(43 + lx, 73 + ly, 1.3);
    P.dot(57 + lx, 73 + ly, 1.3);
  }
  if (o.worried) P.blob(50 + lx * 0.5, 77.6, 1, 1.2, { fill: INK, w: 0.5 });
  else P.path([[47.5 + lx * 0.5, 76.5], [50 + lx * 0.5, 78.5], [52.5 + lx * 0.5, 76.5]], { w: 0.75 });
  P.path(ellipseCtrl(50, 47, 42, 5, 12), { closed: true, w: 1.05 });
  P.path([[39, 87], [37, 92, 1], [63, 92, 1], [61, 87]], { w: 1 });
  if (o.over) o.over(P);
}

// ---------- small things ----------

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
    width: clamp(c.size * 0.2, 1, 1.8),
    seed: c.seed,
    boil,
    amp: 0.3,
  });
}

// Bits of torn plastic.
export function shard(ctx, s, boil) {
  const r = seeded(s.seed);
  const pts = [];
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + r() * 0.8;
    pts.push([Math.cos(a) * s.size * (0.5 + r()), Math.sin(a) * s.size * (0.4 + r() * 0.6), 1]);
  }
  const ca = Math.cos(s.rot);
  const sa = Math.sin(s.rot);
  ctx.save();
  ctx.globalAlpha = s.alpha;
  draw(ctx, pts, {
    tf: (p) => [s.x + p[0] * ca - p[1] * sa, s.y + p[0] * sa + p[1] * ca],
    closed: true,
    fill: s.color || 'rgba(255,252,246,0.75)',
    width: 1.3,
    seed: s.seed,
    boil,
    smooth: false,
    amp: 0.2,
  });
  ctx.restore();
}

export function burstStar(ctx, s, boil) {
  ctx.save();
  ctx.globalAlpha = s.alpha;
  ctx.translate(s.x, s.y);
  ctx.rotate(s.rot);
  const P = pen(ctx, 0, 0, s.size * 4, { boil, seed: s.seed, lw: 1.4 });
  if (s.kind === 'heart') P.heart(50, 50, 10, s.fill);
  else P.sparkle(50, 50, 14, s.fill);
  ctx.restore();
}

export function eyeIcon(ctx, x, y, size, boil) {
  const P = pen(ctx, x, y, size, { boil, seed: 31, lw: 1.2 });
  P.path([[10, 50], [30, 32], [50, 27], [70, 32], [90, 50], [70, 68], [50, 73], [30, 68]], { closed: true, fill: WHITE });
  P.dot(50, 50, 9);
}

export function handIcon(ctx, x, y, size, boil, active) {
  const P = pen(ctx, x, y, size, { boil, seed: 41, lw: 1.3 });
  P.path([[30, 92], [26, 64], [18, 48], [22, 42], [32, 52], [34, 22], [42, 20], [44, 46], [46, 14], [54, 14], [56, 46], [58, 20], [66, 22], [66, 48], [70, 34], [78, 36], [76, 64], [68, 92]], { closed: true, fill: active ? ACCENT.yellow : WHITE });
}

export function soundIcon(ctx, x, y, size, boil, on) {
  const P = pen(ctx, x, y, size, { boil, seed: 45, lw: 1.3 });
  P.path([[14, 40, 1], [30, 40, 1], [52, 20, 1], [52, 80, 1], [30, 60, 1], [14, 60, 1]], { closed: true, fill: on ? ACCENT.yellow : WHITE, smooth: false });
  if (on) {
    P.path([[64, 36], [70, 50], [64, 64]], { w: 0.9 });
    P.path([[74, 26], [84, 50], [74, 74]], { w: 0.9 });
  } else {
    P.path([[64, 38], [86, 62]], { w: 0.9 });
    P.path([[86, 38], [64, 62]], { w: 0.9 });
  }
}

export function shareIcon(ctx, x, y, size, boil) {
  const P = pen(ctx, x, y, size, { boil, seed: 57, lw: 1.9 });
  P.path([[34, 44, 1], [20, 44, 1], [20, 88, 1], [80, 88, 1], [80, 44, 1], [66, 44, 1]], { smooth: false, amp: 0.4 });
  P.path([[50, 66], [50, 10]], { amp: 0.4 });
  P.path([[33, 27, 1], [50, 10, 1], [67, 27, 1]], { smooth: false, amp: 0.4 });
}

export function heartIcon(ctx, x, y, size, boil, on) {
  const P = pen(ctx, x, y, size, { boil, seed: 63, lw: 1.5 });
  P.heart(50, 54, 30, on ? ACCENT.heart : WHITE);
  if (on) P.path([[34, 40], [38, 34]], { w: 0.7, amp: 0.2, color: WHITE });
}

export function flagIcon(ctx, x, y, size, boil, active) {
  const P = pen(ctx, x, y, size, { boil, seed: 51, lw: 1.3 });
  P.path([[28, 92], [28, 12]], { w: 1 });
  P.path([[28, 14], [52, 10], [62, 18], [80, 16], [76, 36], [80, 52], [60, 54], [50, 46], [28, 50]], { closed: true, fill: active ? ACCENT.red : WHITE });
}

export function micIcon(ctx, x, y, size, boil, active) {
  const P = pen(ctx, x, y, size, { boil, seed: 3, lw: 1.3 });
  P.path([[38, 14], [62, 14], [64, 50], [50, 60], [36, 50]], { closed: true, fill: active ? ACCENT.red : WHITE });
  P.path([[26, 44], [30, 62], [50, 70], [70, 62], [74, 44]]);
  P.path([[50, 70], [50, 86]]);
  P.path([[36, 88], [64, 88]]);
}

export function arrow(ctx, from, to, boil, seed = 61, bend = 0.25) {
  const mx = (from[0] + to[0]) / 2;
  const my = (from[1] + to[1]) / 2;
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const ctrl = [from, [mx - dy * bend, my + dx * bend], to];
  const len = Math.hypot(dx, dy);
  draw(ctx, ctrl, { width: 1.8, seed, boil, amp: 0.6 });
  const a = Math.atan2(to[1] - ctrl[1][1], to[0] - ctrl[1][0]);
  const head = Math.min(12, len * 0.25);
  draw(ctx, [[to[0] - Math.cos(a - 0.5) * head, to[1] - Math.sin(a - 0.5) * head], to, [to[0] - Math.cos(a + 0.5) * head, to[1] - Math.sin(a + 0.5) * head]], { width: 1.8, seed: seed + 1, boil, amp: 0.3, smooth: false });
}

export { hatch };
