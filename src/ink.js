// Hand-drawn ink toolkit: wobbly marker strokes, boiling lines, crayon grain, hatching.

export const INK = '#211b17';
export const PAPER = '#f6ece0';
export const WHITE = '#fffaf3';
export const ACCENT = {
  red: '#e0533d',
  orange: '#ee9a3a',
  yellow: '#f4c94a',
  green: '#4f9a5a',
  blue: '#6c9fd8',
  pink: '#ee8fb3',
  cookie: '#f3c27e',
  cookieDeep: '#dca15b',
  speck: '#8a5526',
  heart: '#e5534b',
  gold: '#f2bd2c',
  plastic: 'rgba(255, 252, 246, 0.42)',
};

export function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function seeded(seed) {
  let a = Math.floor(seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

// Hermite spline through control points. A point with a truthy third value is a sharp corner.
export function spline(ctrl, closed, steps = 8) {
  const n = ctrl.length;
  if (n < 2) return ctrl.map((p) => [p[0], p[1]]);
  const get = (i) => (closed ? ctrl[((i % n) + n) % n] : ctrl[clamp(i, 0, n - 1)]);
  const tangent = (i) => {
    const p = get(i);
    if (p[2]) return [0, 0];
    const a = get(i - 1);
    const b = get(i + 1);
    return [(b[0] - a[0]) * 0.5, (b[1] - a[1]) * 0.5];
  };
  const out = [];
  const segments = closed ? n : n - 1;
  for (let i = 0; i < segments; i += 1) {
    const p0 = get(i);
    const p1 = get(i + 1);
    const m0 = tangent(i);
    const m1 = tangent(i + 1);
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      out.push([
        h00 * p0[0] + h10 * m0[0] + h01 * p1[0] + h11 * m1[0],
        h00 * p0[1] + h10 * m0[1] + h01 * p1[1] + h11 * m1[1],
      ]);
    }
  }
  if (!closed) out.push([get(n - 1)[0], get(n - 1)[1]]);
  return out;
}

export function resample(pts, closed, spacing = 3) {
  if (pts.length < 2) return pts.slice();
  const src = closed ? pts.concat([pts[0]]) : pts;
  const out = [src[0]];
  let carry = 0;
  for (let i = 1; i < src.length; i += 1) {
    const a = src[i - 1];
    const b = src[i];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let d = spacing - carry;
    while (d <= len) {
      const t = d / len;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      d += spacing;
    }
    carry = len - (d - spacing);
  }
  if (!closed) out.push(src[src.length - 1]);
  else if (out.length > 2) out.pop();
  return out;
}

// Offsets points along their normals with smooth periodic noise. Boil changes the phases.
export function wobble(pts, closed, seed, boil, amp = 1.2) {
  const n = pts.length;
  if (n < 3 || amp === 0) return pts;
  let total = 0;
  const acc = [0];
  for (let i = 1; i < n; i += 1) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    acc.push(total);
  }
  if (closed) total += Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]);
  const k = Math.max(1, Math.round(total / 70));
  const r = seeded(seed * 17.13 + boil * 3.71 + 0.5);
  const ph1 = r() * 6.283;
  const ph2 = r() * 6.283;
  const ph3 = r() * 6.283;
  const out = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const prev = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const u = (acc[i] / total) * 6.283;
    const off = amp * (
      Math.sin(u * k + ph1) * 0.62
      + Math.sin(u * (k * 2 + 1) + ph2) * 0.28
      + Math.sin(u * (k * 5 + 3) + ph3) * 0.1
    );
    out[i] = [pts[i][0] - (dy / len) * off, pts[i][1] + (dx / len) * off];
  }
  return out;
}

export function tracePts(ctx, pts, closed) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  if (closed) ctx.closePath();
}

// Draw a shape from control points. Returns the wobbled screen points.
export function draw(ctx, ctrl, o = {}) {
  const tf = o.tf || ((p) => p);
  const closed = Boolean(o.closed);
  const mapped = ctrl.map((p) => {
    const q = tf(p);
    return [q[0], q[1], p[2]];
  });
  const base = o.smooth === false ? mapped.map((p) => [p[0], p[1]]) : spline(mapped, closed, 8);
  const dense = resample(base, closed, 3);
  const pts = wobble(dense, closed, o.seed || 1, o.boil || 0, o.amp ?? 1.1);
  if (o.fill) {
    ctx.fillStyle = o.fill;
    tracePts(ctx, pts, closed);
    ctx.fill();
  }
  if (o.stroke !== false) {
    ctx.strokeStyle = o.color || INK;
    ctx.lineWidth = o.width || 3;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    tracePts(ctx, pts, closed);
    ctx.stroke();
  }
  return pts;
}

export function ellipseCtrl(cx, cy, rx, ry, count = 9, jitterSeed = 0) {
  const r = seeded(jitterSeed + 1);
  const pts = [];
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    const j = jitterSeed ? 1 + (r() - 0.5) * 0.12 : 1;
    pts.push([cx + Math.cos(a) * rx * j, cy + Math.sin(a) * ry * j]);
  }
  return pts;
}

// Parallel hand-drawn hatch lines clipped to a polygon (screen points).
export function hatch(ctx, poly, o = {}) {
  const { angle = -0.75, gap = 5, width = 1.4, seed = 1, boil = 0, color = INK } = o;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p[0]);
    minY = Math.min(minY, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxY = Math.max(maxY, p[1]);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const radius = Math.hypot(maxX - minX, maxY - minY) / 2 + 4;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const r = seeded(seed * 3.3 + boil * 1.7);
  ctx.save();
  tracePts(ctx, poly, true);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let d = -radius; d <= radius; d += gap) {
    const off = d + (r() - 0.5) * gap * 0.35;
    const x0 = cx - sa * off - ca * radius;
    const y0 = cy + ca * off - sa * radius;
    const x1 = cx - sa * off + ca * radius;
    const y1 = cy + ca * off + sa * radius;
    const bend = (r() - 0.5) * 2.2;
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2 - sa * bend, (y0 + y1) / 2 + ca * bend, x1, y1);
  }
  ctx.stroke();
  ctx.restore();
}

export function inkDot(ctx, x, y, r, seed = 1, boil = 0, color = INK) {
  const rr = seeded(seed * 5.1 + boil * 2.3);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x + (rr() - 0.5) * r * 0.35, y + (rr() - 0.5) * r * 0.35, r * (0.9 + rr() * 0.2), r * (0.9 + rr() * 0.2), rr() * 3, 0, Math.PI * 2);
  ctx.fill();
}

// Crayon tooth: a repeating speckle that is erased out of everything drawn on a layer.
let grainPattern = null;
export function grain(ctx, width, height, strength = 0.32) {
  if (!grainPattern) {
    const c = document.createElement('canvas');
    c.width = 192;
    c.height = 192;
    const g = c.getContext('2d');
    const r = seeded(42);
    for (let i = 0; i < 2600; i += 1) {
      const a = 0.25 + r() * 0.75;
      g.fillStyle = `rgba(0,0,0,${a})`;
      const s = r() < 0.85 ? 1 : 2;
      g.fillRect(Math.floor(r() * 192), Math.floor(r() * 192), s, s * (r() < 0.5 ? 1 : 2));
    }
    for (let i = 0; i < 90; i += 1) {
      g.strokeStyle = `rgba(0,0,0,${0.15 + r() * 0.3})`;
      g.lineWidth = 0.8;
      const x = r() * 192;
      const y = r() * 192;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.3) * 9, y + (r() - 0.5) * 3);
      g.stroke();
    }
    grainPattern = ctx.createPattern(c, 'repeat');
  }
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = strength;
  ctx.fillStyle = grainPattern;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

export function paperDataUrl() {
  const c = document.createElement('canvas');
  c.width = 420;
  c.height = 420;
  const g = c.getContext('2d');
  g.fillStyle = PAPER;
  g.fillRect(0, 0, 420, 420);
  const r = seeded(7);
  for (let i = 0; i < 9000; i += 1) {
    const v = r();
    g.fillStyle = v < 0.5 ? `rgba(90,70,40,${0.035 + r() * 0.05})` : `rgba(255,255,255,${0.2 + r() * 0.3})`;
    g.fillRect(r() * 420, r() * 420, 1 + r() * 1.2, 1 + r() * 1.2);
  }
  for (let i = 0; i < 140; i += 1) {
    g.strokeStyle = `rgba(110,90,60,${0.04 + r() * 0.06})`;
    g.lineWidth = 0.7;
    const x = r() * 420;
    const y = r() * 420;
    const a = r() * Math.PI;
    const l = 4 + r() * 14;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 2, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return c.toDataURL('image/png');
}
