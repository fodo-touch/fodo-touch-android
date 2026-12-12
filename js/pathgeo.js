/**
 * Geometri path Bézier. Titik: {x, y, ix, iy, ox, oy, smooth}; (ix,iy) dan (ox,oy) adalah
 * offset handle masuk/keluar relatif terhadap titik. Tanpa handle = sudut lurus.
 */
const STEPS = 24;

const control = (a, b) => [a.x + a.ox, a.y + a.oy, b.x + b.ix, b.y + b.iy];

/** Pasangan (titik awal, titik akhir, indeks awal) untuk tiap ruas. */
export function segments(points, closed) {
  const list = [];
  for (let i = 1; i < points.length; i++) list.push([points[i - 1], points[i], i - 1]);
  if (closed && points.length > 2) list.push([points.at(-1), points[0], points.length - 1]);
  return list;
}

export function tracePath(ctx, points, closed) {
  if (!points.length) return;
  ctx.moveTo(points[0].x, points[0].y);
  for (const [a, b] of segments(points, closed)) ctx.bezierCurveTo(...control(a, b), b.x, b.y);
  if (closed && points.length > 2) ctx.closePath();
}

export function bezierAt(a, b, t) {
  const [x1, y1, x2, y2] = control(a, b);
  const u = 1 - t;
  const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: w[0] * a.x + w[1] * x1 + w[2] * x2 + w[3] * b.x, y: w[0] * a.y + w[1] * y1 + w[2] * y2 + w[3] * b.y };
}

export function pathBounds(points, closed) {
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
  const take = (p) => {
    left = Math.min(left, p.x); right = Math.max(right, p.x);
    top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
  };
  points.forEach(take);
  for (const [a, b] of segments(points, closed)) for (let k = 1; k < STEPS; k++) take(bezierAt(a, b, k / STEPS));
  return { left, top, right, bottom };
}

/** Ruas terdekat dari titik layar `pos`. project: titik path -> koordinat layar. */
export function nearestOnPath(points, closed, project, pos) {
  let best = null;
  for (const [a, b, index] of segments(points, closed)) {
    let prev = project(a);
    for (let k = 1; k <= STEPS; k++) {
      const cur = project(bezierAt(a, b, k / STEPS));
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      const len = dx * dx + dy * dy;
      const u = len ? Math.min(1, Math.max(0, ((pos.x - prev.x) * dx + (pos.y - prev.y) * dy) / len)) : 0;
      const d = Math.hypot(prev.x + dx * u - pos.x, prev.y + dy * u - pos.y);
      if (!best || d < best.d) best = { index, t: (k - 1 + u) / STEPS, d };
      prev = cur;
    }
  }
  return best;
}

const mix = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });

/** Menyisipkan titik pada ruas `index` di posisi t tanpa mengubah bentuk kurva (de Casteljau). */
export function splitSegment(points, index, t) {
  const next = points.map((p) => ({ ...p }));
  const a = next[index];
  const bi = (index + 1) % next.length;
  const b = next[bi];
  if (!a.ox && !a.oy && !b.ix && !b.iy) {
    // ruas lurus: titik baru juga sudut lurus (tanpa handle)
    const at = bezierAt(a, b, t);
    next.splice(index + 1, 0, { x: at.x, y: at.y, ix: 0, iy: 0, ox: 0, oy: 0, smooth: false });
    return next;
  }
  const [x1, y1, x2, y2] = control(a, b);
  const p1 = { x: x1, y: y1 };
  const p2 = { x: x2, y: y2 };
  const ab = mix(a, p1, t);
  const bc = mix(p1, p2, t);
  const cd = mix(p2, b, t);
  const abc = mix(ab, bc, t);
  const bcd = mix(bc, cd, t);
  const m = mix(abc, bcd, t);
  a.ox = ab.x - a.x; a.oy = ab.y - a.y;
  b.ix = cd.x - b.x; b.iy = cd.y - b.y;
  const curved = Math.hypot(abc.x - m.x, abc.y - m.y) > 0.01 || Math.hypot(bcd.x - m.x, bcd.y - m.y) > 0.01;
  next.splice(index + 1, 0, { x: m.x, y: m.y, ix: abc.x - m.x, iy: abc.y - m.y, ox: bcd.x - m.x, oy: bcd.y - m.y, smooth: curved });
  return next;
}

/** Mengubah titik menjadi halus (handle dari tetangga) atau sudut (handle dihapus). */
export function setSmooth(points, index, closed, smooth) {
  const p = { ...points[index] };
  const n = points.length;
  if (!smooth) return { ...p, ix: 0, iy: 0, ox: 0, oy: 0, smooth: false };
  const prev = points[index - 1] || (closed && n > 2 ? points[n - 1] : null);
  const next = points[index + 1] || (closed && n > 2 ? points[0] : null);
  if (!prev && !next) return null;
  let dx; let dy;
  if (prev && next) { dx = (next.x - prev.x) / 6; dy = (next.y - prev.y) / 6; }
  else if (next) { dx = (next.x - p.x) / 3; dy = (next.y - p.y) / 3; }
  else { dx = (p.x - prev.x) / 3; dy = (p.y - prev.y) / 3; }
  return { ...p, ox: dx, oy: dy, ix: -dx, iy: -dy, smooth: true };
}
