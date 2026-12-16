// Verlet particle sheet with breakable constraints. Adapted from tear-reality-demo (MIT).

export function createSheet({ x, y, width, height, columns, rows, irregularity = 0.3 }) {
  const particles = [];
  const constraints = [];
  const idx = (cx, cy) => cy * (columns + 1) + cx;
  const cw = width / columns;
  const ch = height / rows;
  for (let cy = 0; cy <= rows; cy += 1) {
    for (let cx = 0; cx <= columns; cx += 1) {
      const u = cx / columns;
      const v = cy / rows;
      const pinned = cx === 0 || cy === 0 || cx === columns || cy === rows;
      const jx = pinned ? 0 : noise(cx, cy, 17) * cw * irregularity;
      const jy = pinned ? 0 : noise(cx, cy, 41) * ch * irregularity;
      const px = x + u * width + jx;
      const py = y + v * height + jy;
      particles.push({ x: px, y: py, oldX: px, oldY: py, u, v, pinX: px, pinY: py, pinned });
    }
  }
  const link = (a, b, stiffness) => {
    const pa = particles[a];
    const pb = particles[b];
    constraints.push({ a, b, rest: Math.hypot(pb.x - pa.x, pb.y - pa.y), stiffness, broken: false, damage: 0 });
  };
  for (let cy = 0; cy <= rows; cy += 1) {
    for (let cx = 0; cx <= columns; cx += 1) {
      if (cx < columns) link(idx(cx, cy), idx(cx + 1, cy), 0.92);
      if (cy < rows) link(idx(cx, cy), idx(cx, cy + 1), 0.92);
      if (cx < columns && cy < rows) {
        link(idx(cx, cy), idx(cx + 1, cy + 1), 0.35);
        link(idx(cx + 1, cy), idx(cx, cy + 1), 0.35);
      }
    }
  }
  const sheet = { x, y, width, height, columns, rows, particles, constraints, grabbed: [], pointer: null, brokenCount: 0 };
  sheet.structural = Math.max(cw, ch) * 1.18;
  return sheet;
}

export function translateSheet(sheet, dx, dy) {
  for (const p of sheet.particles) {
    p.x += dx; p.y += dy; p.oldX += dx; p.oldY += dy; p.pinX += dx; p.pinY += dy;
  }
  sheet.x += dx;
  sheet.y += dy;
}

export function beginGrab(sheet, point, radius) {
  const picked = [];
  let nearest = -1;
  let nearestD = Infinity;
  sheet.particles.forEach((p, i) => {
    const d = Math.hypot(p.x - point.x, p.y - point.y);
    if (d < nearestD) { nearestD = d; nearest = i; }
    if (!p.pinned && d <= radius) picked.push({ index: i, offsetX: p.x - point.x, offsetY: p.y - point.y, weight: 1 - d / radius });
  });
  if (!picked.length && nearest >= 0 && !sheet.particles[nearest].pinned) {
    const p = sheet.particles[nearest];
    picked.push({ index: nearest, offsetX: p.x - point.x, offsetY: p.y - point.y, weight: 1 });
  }
  sheet.grabbed = picked;
  sheet.pointer = point;
}

export function moveGrab(sheet, point) { sheet.pointer = point; }

export function releaseGrab(sheet) { sheet.grabbed = []; sheet.pointer = null; }

function segDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (!l2) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

// Pull the sheet along a drag segment and accumulate damage on nearby links.
export function stress(sheet, from, to, radius, strength = 1) {
  let broken = 0;
  const pull = Math.hypot(to.x - from.x, to.y - from.y);
  const speed = Math.min(1.8, Math.max(0.35, pull / 30));
  for (const p of sheet.particles) {
    if (p.pinned) continue;
    const d = segDist(p, from, to);
    if (d > radius * 1.7) continue;
    const f = (1 - d / (radius * 1.7)) * speed * strength * 0.16;
    p.x += (to.x - p.x) * f;
    p.y += (to.y - p.y) * f;
  }
  for (const c of sheet.constraints) {
    if (c.broken || c.rest > sheet.structural) continue;
    const a = sheet.particles[c.a];
    const b = sheet.particles[c.b];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const d = segDist(mid, from, to);
    if (d > radius) continue;
    const stretch = Math.hypot(b.x - a.x, b.y - a.y) / c.rest;
    c.damage += (1 - d / radius) * speed * strength * (stretch > 1.08 ? 0.32 : 0.12);
    if (c.damage > 1.05 && stretch > 1.06) {
      c.broken = true;
      broken += 1;
    }
  }
  sheet.brokenCount += broken;
  return broken;
}

export function step(sheet, o = {}) {
  const { damping = 0.97, gravity = 0.02, iterations = 3, tearRatio = 3, grabStrength = 0.9, tearSegment = null, tearRadius = 20, pinDrift = 0, free = false } = o;
  for (const p of sheet.particles) {
    if (p.pinned && !free) {
      p.x += (p.pinX - p.x) * 0.2;
      p.y += (p.pinY - p.y) * 0.2;
      p.oldX = p.x;
      p.oldY = p.y;
      continue;
    }
    const vx = (p.x - p.oldX) * damping;
    const vy = (p.y - p.oldY) * damping;
    p.oldX = p.x;
    p.oldY = p.y;
    p.x += vx;
    p.y += vy + gravity;
    if (pinDrift > 0) {
      const dx = (p.pinX - p.x) * pinDrift;
      const dy = (p.pinY - p.y) * pinDrift;
      p.x += dx;
      p.y += dy;
      p.oldX += dx * 0.72;
      p.oldY += dy * 0.72;
    }
  }
  if (sheet.pointer) applyGrab(sheet, grabStrength);
  let broken = 0;
  for (let it = 0; it < iterations; it += 1) {
    for (const c of sheet.constraints) {
      if (c.broken) continue;
      const a = sheet.particles[c.a];
      const b = sheet.particles[c.b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > c.rest * tearRatio && tearSegment && c.rest <= sheet.structural
        && segDist({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, tearSegment.from, tearSegment.to) <= tearRadius) {
        c.broken = true;
        broken += 1;
        continue;
      }
      const k = ((d - c.rest) / d) * c.stiffness * 0.5;
      const aFixed = a.pinned && !free;
      const bFixed = b.pinned && !free;
      if (!aFixed) { a.x += dx * k; a.y += dy * k; }
      if (!bFixed) { b.x -= dx * k; b.y -= dy * k; }
    }
  }
  if (sheet.pointer) applyGrab(sheet, grabStrength * 0.55);
  sheet.brokenCount += broken;
  return broken;
}

function applyGrab(sheet, strength) {
  for (const g of sheet.grabbed) {
    const p = sheet.particles[g.index];
    const tx = sheet.pointer.x + g.offsetX * 0.34;
    const ty = sheet.pointer.y + g.offsetY * 0.34;
    const f = strength * (0.35 + g.weight * 0.65);
    p.x += (tx - p.x) * f;
    p.y += (ty - p.y) * f;
  }
}

// Slice a short tear along a segment and leave it gaping open (used for taps).
export function cut(sheet, from, to, radius) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  let broken = 0;
  for (const c of sheet.constraints) {
    if (c.broken) continue;
    const a = sheet.particles[c.a];
    const b = sheet.particles[c.b];
    if (segDist({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, from, to) <= radius) {
      c.broken = true;
      broken += 1;
    }
  }
  const reach = radius * 2.6;
  for (const p of sheet.particles) {
    const d = segDist(p, from, to);
    if (d > reach) continue;
    const side = Math.sign((p.x - from.x) * nx + (p.y - from.y) * ny) || 1;
    const push = side * radius * 0.7 * (1 - d / reach);
    p.pinned = false;
    p.pinX += nx * push;
    p.pinY += ny * push;
    p.x += nx * push * 0.4;
    p.y += ny * push * 0.4;
    p.oldX = p.x - nx * push * 0.5;
    p.oldY = p.y - ny * push * 0.5;
  }
  sheet.brokenCount += broken;
  return broken;
}

// Split the sheet in two along a line and fling both sides away.
export function splitAndFling(sheet, a, b, power = 9, spin = 0) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const side = (p) => (p.x - a.x) * nx + (p.y - a.y) * ny;
  for (const c of sheet.constraints) {
    if (c.broken) continue;
    if (Math.sign(side(sheet.particles[c.a])) !== Math.sign(side(sheet.particles[c.b]))) {
      c.broken = true;
      sheet.brokenCount += 1;
    }
  }
  // centroid of each side so the flaps can spin as they fly
  const cen = { 1: { x: 0, y: 0, n: 0 }, '-1': { x: 0, y: 0, n: 0 } };
  for (const p of sheet.particles) {
    const c = cen[Math.sign(side(p)) || 1];
    c.x += p.x; c.y += p.y; c.n += 1;
  }
  for (const p of sheet.particles) {
    const s = Math.sign(side(p)) || 1;
    const c = cen[s];
    const cx = c.x / (c.n || 1);
    const cy = c.y / (c.n || 1);
    const jitter = 0.7 + noise(p.u * 50, p.v * 50, 3) * 0.3;
    // spin: velocity perpendicular to the radius, opposite for each side
    const w = spin * s;
    const sx = -(p.y - cy) * w;
    const sy = (p.x - cx) * w;
    p.oldX = p.x - (nx * s * power * jitter + sx);
    p.oldY = p.y - (ny * s * power * jitter + sy) + power * 0.55;
  }
  releaseGrab(sheet);
}

function triangles(sheet, cx, cy) {
  const stride = sheet.columns + 1;
  const a = cy * stride + cx;
  const b = a + 1;
  const c = a + stride;
  const d = c + 1;
  const flip = noise(cx, cy, 5) > 0;
  return flip ? [[a, c, d], [a, d, b]] : [[a, c, b], [b, c, d]];
}

const key = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a);

// Returns the triangle index list that is still intact, plus the torn boundary edges.
export function topology(sheet) {
  const broken = new Set();
  for (const c of sheet.constraints) if (c.broken) broken.add(key(c.a, c.b));
  const tris = [];
  const edgeCount = new Map();
  let torn = 0;
  for (let cy = 0; cy < sheet.rows; cy += 1) {
    for (let cx = 0; cx < sheet.columns; cx += 1) {
      for (const [a, b, c] of triangles(sheet, cx, cy)) {
        if (broken.has(key(a, b)) || broken.has(key(b, c)) || broken.has(key(c, a))) { torn += 1; continue; }
        tris.push(a, b, c);
        for (const k of [key(a, b), key(b, c), key(c, a)]) edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
      }
    }
  }
  const edges = [];
  const P = sheet.particles;
  for (const [k, n] of edgeCount) {
    if (n !== 1) continue;
    const a = Math.floor(k / 1e6);
    const b = k % 1e6;
    if (P[a].pinned && P[b].pinned && (P[a].u === P[b].u || P[a].v === P[b].v)) continue;
    edges.push(a, b);
  }
  return { tris, edges, tornRatio: torn / (sheet.rows * sheet.columns * 2) };
}

function noise(x, y, salt) {
  const v = Math.sin(x * 127.1 + y * 311.7 + salt * 53.3) * 43758.5453;
  return (v - Math.floor(v) - 0.5) * 2;
}
