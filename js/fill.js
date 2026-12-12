/**
 * Isi otomatis (perkiraan content-aware): inpainting berbasis patch (PatchMatch + voting, piramida gambar).
 * Mengisi area terpilih dengan potongan tekstur dari bagian gambar yang tidak terpilih.
 * Murni fungsi piksel (tanpa DOM). Bukan Content-Aware Fill milik Photoshop: bagus untuk tekstur berulang
 * (rumput, langit, dinding, pasir), kurang andal untuk struktur kompleks atau area yang sangat besar.
 */
const R = 3; // radius patch: 7 x 7
const WORK_HOLE = 320; // sisi lubang terbesar pada resolusi kerja
const tick = () => new Promise((r) => setTimeout(r, 0));

const rng = (seed) => {
  let s = seed >>> 0 || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
};

/** Dilatasi (filter maksimum) persegi, terpisah. */
function dilate(map, w, h, r) {
  const pass = (src, dst, len, lines, stride, step) => {
    for (let l = 0; l < lines; l++) {
      const base = l * stride;
      for (let i = 0; i < len; i++) {
        let m = 0;
        for (let k = Math.max(0, i - r); k <= Math.min(len - 1, i + r); k++) { const v = src[base + k * step]; if (v > m) m = v; }
        dst[base + i * step] = m;
      }
    }
  };
  const tmp = new Uint8Array(map.length);
  const out = new Uint8Array(map.length);
  pass(map, tmp, w, h, w, 1);
  pass(tmp, out, h, w, 1, w);
  return out;
}

const integral = (hole, w, h) => {
  const W = w + 1;
  const I = new Int32Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += hole[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; }
  }
  return I;
};

function prepare(level) {
  const { w, h, hole } = level;
  const I = integral(hole, w, h);
  const W = w + 1;
  const valid = new Uint8Array(w * h);
  const src = [];
  const tgt = [];
  for (let y = R; y < h - R; y++) {
    for (let x = R; x < w - R; x++) {
      const c = I[(y + R + 1) * W + x + R + 1] - I[(y - R) * W + x + R + 1] - I[(y + R + 1) * W + x - R] + I[(y - R) * W + x - R];
      if (c === 0) { valid[y * w + x] = 1; src.push(y * w + x); } else tgt.push(y * w + x);
    }
  }
  level.valid = valid;
  level.src = Int32Array.from(src);
  level.tgt = Int32Array.from(tgt);
}

/** Level pertama: gambar window dikecilkan faktor s (kotak rata-rata piksel yang diketahui). */
function fromImage(data, width, hole, x0, y0, w, h, s, fullW, fullH) {
  const rgb = new Float32Array(w * h * 3);
  const out = new Uint8Array(w * h);
  for (let Y = 0; Y < h; Y++) {
    for (let X = 0; X < w; X++) {
      let n = 0; let all = 0; let anyHole = 0;
      let kr = 0; let kg = 0; let kb = 0; let ar = 0; let ag = 0; let ab = 0;
      const ya = y0 + Y * s; const xa = x0 + X * s;
      for (let y = ya; y < Math.min(ya + s, fullH); y++) {
        for (let x = xa; x < Math.min(xa + s, fullW); x++) {
          const p = y * width + x; const i = p * 4;
          all++; ar += data[i]; ag += data[i + 1]; ab += data[i + 2];
          if (hole[p]) anyHole = 1; else { n++; kr += data[i]; kg += data[i + 1]; kb += data[i + 2]; }
        }
      }
      const o = (Y * w + X) * 3;
      if (n) { rgb[o] = kr / n; rgb[o + 1] = kg / n; rgb[o + 2] = kb / n; } else if (all) { rgb[o] = ar / all; rgb[o + 1] = ag / all; rgb[o + 2] = ab / all; }
      out[Y * w + X] = anyHole;
    }
  }
  return { w, h, rgb, hole: out };
}

/** Level lebih kasar (2x lebih kecil). Lubang = ada piksel lubang di blok. */
function down(level) {
  const w = (level.w + 1) >> 1; const h = (level.h + 1) >> 1;
  const rgb = new Float32Array(w * h * 3);
  const hole = new Uint8Array(w * h);
  for (let Y = 0; Y < h; Y++) {
    for (let X = 0; X < w; X++) {
      let n = 0; let all = 0; let anyHole = 0;
      const k = [0, 0, 0]; const a = [0, 0, 0];
      for (let y = 2 * Y; y < Math.min(2 * Y + 2, level.h); y++) {
        for (let x = 2 * X; x < Math.min(2 * X + 2, level.w); x++) {
          const p = y * level.w + x;
          all++;
          for (let c = 0; c < 3; c++) a[c] += level.rgb[p * 3 + c];
          if (level.hole[p]) anyHole = 1; else { n++; for (let c = 0; c < 3; c++) k[c] += level.rgb[p * 3 + c]; }
        }
      }
      for (let c = 0; c < 3; c++) rgb[(Y * w + X) * 3 + c] = n ? k[c] / n : a[c] / all;
      hole[Y * w + X] = anyHole;
    }
  }
  return { w, h, rgb, hole };
}

/** Isi awal level terkasar: rata-rata tetangga yang sudah diketahui, lapis demi lapis dari tepi lubang. */
function onion(level) {
  const { w, h, rgb, hole } = level;
  const known = new Uint8Array(w * h);
  let remaining = 0;
  for (let p = 0; p < w * h; p++) { known[p] = hole[p] ? 0 : 1; remaining += hole[p]; }
  while (remaining) {
    const layer = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (known[p]) continue;
        let n = 0; let r = 0; let g = 0; let b = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx; const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const q = ny * w + nx;
            if (known[q]) { n++; r += rgb[q * 3]; g += rgb[q * 3 + 1]; b += rgb[q * 3 + 2]; }
          }
        }
        if (n) layer.push([p, r / n, g / n, b / n]);
      }
    }
    if (!layer.length) throw new Error('Tidak ada area sumber di sekitar seleksi');
    for (const [p, r, g, b] of layer) { rgb[p * 3] = r; rgb[p * 3 + 1] = g; rgb[p * 3 + 2] = b; known[p] = 1; remaining--; }
  }
}

function patchDistance(rgb, w, tx, ty, sx, sy, limit) {
  let sum = 0;
  for (let dy = -R; dy <= R; dy++) {
    let t = ((ty + dy) * w + tx - R) * 3;
    let s = ((sy + dy) * w + sx - R) * 3;
    for (let k = 0; k < (2 * R + 1) * 3; k++) { const d = rgb[t++] - rgb[s++]; sum += d * d; }
    if (sum >= limit) return sum;
  }
  return sum;
}

function initNearest(level, previous, rand) {
  const { w, h, tgt, src, valid, rgb } = level;
  const nn = new Int32Array(w * h).fill(-1);
  const dist = new Float32Array(w * h);
  for (const t of tgt) {
    const tx = t % w; const ty = (t / w) | 0;
    let s = -1;
    if (previous) {
      const pp = (ty >> 1) * previous.w + (tx >> 1);
      const ps = previous.nn[pp];
      if (ps >= 0) {
        const sx = Math.min(w - R - 1, Math.max(R, (ps % previous.w) * 2 + (tx & 1)));
        const sy = Math.min(h - R - 1, Math.max(R, ((ps / previous.w) | 0) * 2 + (ty & 1)));
        if (valid[sy * w + sx]) s = sy * w + sx;
      }
    }
    if (s < 0) s = src[(rand() * src.length) | 0];
    nn[t] = s;
    dist[t] = patchDistance(rgb, w, tx, ty, s % w, (s / w) | 0, Infinity);
  }
  level.nn = nn;
  level.dist = dist;
}

function patchMatch(level, iteration, rand) {
  const { w, h, rgb, valid, tgt, nn, dist } = level;
  const forward = iteration % 2 === 0;
  const step = forward ? -1 : 1;
  const len = tgt.length;
  for (let n = 0; n < len; n++) {
    const t = tgt[forward ? n : len - 1 - n];
    const tx = t % w; const ty = (t / w) | 0;
    let best = nn[t]; let bd = dist[t];
    let bx = best % w; let by = (best / w) | 0;
    const tryCandidate = (sx, sy) => {
      if (sx < R || sy < R || sx >= w - R || sy >= h - R || !valid[sy * w + sx]) return;
      const d = patchDistance(rgb, w, tx, ty, sx, sy, bd);
      if (d < bd) { bd = d; bx = sx; by = sy; best = sy * w + sx; }
    };
    // propagasi dari tetangga yang sudah diproses
    for (const [ox, oy] of [[step, 0], [0, step]]) {
      const ns = nn[t + oy * w + ox];
      if (ns >= 0) tryCandidate((ns % w) - ox, ((ns / w) | 0) - oy);
    }
    // pencarian acak dengan radius mengecil
    for (let rad = Math.max(w, h); rad >= 1; rad = Math.floor(rad / 2)) {
      tryCandidate(bx + Math.round((rand() * 2 - 1) * rad), by + Math.round((rand() * 2 - 1) * rad));
    }
    nn[t] = best; dist[t] = bd;
  }
}

/** Setiap piksel lubang = rata-rata piksel sumber dari semua patch yang menutupinya. */
function vote(level) {
  const { w, rgb, hole, tgt, nn } = level;
  const acc = new Float32Array(rgb.length);
  const cnt = new Float32Array(hole.length);
  for (const t of tgt) {
    const s = nn[t];
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const q = t + dy * w + dx;
        if (!hole[q]) continue;
        const sp = (s + dy * w + dx) * 3;
        acc[q * 3] += rgb[sp]; acc[q * 3 + 1] += rgb[sp + 1]; acc[q * 3 + 2] += rgb[sp + 2];
        cnt[q]++;
      }
    }
  }
  for (let q = 0; q < hole.length; q++) {
    if (hole[q] && cnt[q]) { rgb[q * 3] = acc[q * 3] / cnt[q]; rgb[q * 3 + 1] = acc[q * 3 + 1] / cnt[q]; rgb[q * 3 + 2] = acc[q * 3 + 2] / cnt[q]; }
  }
}

function upsample(from, to) {
  for (let y = 0; y < to.h; y++) {
    for (let x = 0; x < to.w; x++) {
      const p = y * to.w + x;
      if (!to.hole[p]) continue;
      const fx = Math.min(from.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
      const fy = Math.min(from.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
      const x0 = Math.floor(fx); const y0 = Math.floor(fy);
      const x1 = Math.min(from.w - 1, x0 + 1); const y1 = Math.min(from.h - 1, y0 + 1);
      const ax = fx - x0; const ay = fy - y0;
      for (let c = 0; c < 3; c++) {
        const v = (from.rgb[(y0 * from.w + x0) * 3 + c] * (1 - ax) + from.rgb[(y0 * from.w + x1) * 3 + c] * ax) * (1 - ay)
          + (from.rgb[(y1 * from.w + x0) * 3 + c] * (1 - ax) + from.rgb[(y1 * from.w + x1) * 3 + c] * ax) * ay;
        to.rgb[p * 3 + c] = v;
      }
    }
  }
}

/**
 * src: {data RGBA, width, height}; alpha: Uint8Array (0..255) area yang diisi.
 * opsi: expand (px, perluas area), onProgress(0..1), signal (AbortSignal), seed.
 * Mengembalikan Uint8ClampedArray RGBA baru (gambar asli tidak diubah).
 */
export async function inpaint({ data, width, height }, alpha, { expand = 2, onProgress = () => {}, signal, seed = 1234 } = {}) {
  const fill = expand > 0 ? dilate(alpha, width, height, expand) : alpha;
  let minx = width; let miny = height; let maxx = -1; let maxy = -1;
  const hole = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!fill[y * width + x]) continue;
      hole[y * width + x] = 1;
      if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
    }
  }
  const out = new Uint8ClampedArray(data);
  if (maxx < 0) return out;
  const span = Math.max(maxx - minx + 1, maxy - miny + 1);
  let k0 = 0;
  while (span / 2 ** k0 > WORK_HOLE) k0++;
  const s0 = 2 ** k0;
  const margin = Math.max(24 * s0, Math.round(span * 0.75));
  const wx0 = Math.max(0, minx - margin); const wy0 = Math.max(0, miny - margin);
  const wx1 = Math.min(width, maxx + 1 + margin); const wy1 = Math.min(height, maxy + 1 + margin);
  const lw = Math.ceil((wx1 - wx0) / s0); const lh = Math.ceil((wy1 - wy0) / s0);
  const levels = [fromImage(data, width, hole, wx0, wy0, lw, lh, s0, width, height)];
  const holeSpan = (l) => { let a = l.w; let b = 0; let c = l.h; let d = 0; for (let p = 0; p < l.hole.length; p++) if (l.hole[p]) { const x = p % l.w; const y = (p / l.w) | 0; if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y; } return Math.max(b - a + 1, d - c + 1); };
  while (levels.length < 6 && holeSpan(levels[levels.length - 1]) > 14 && Math.min(levels[levels.length - 1].w, levels[levels.length - 1].h) > 40) levels.push(down(levels[levels.length - 1]));
  levels.forEach(prepare);
  while (levels.length > 1 && !levels[levels.length - 1].src.length) levels.pop();
  if (!levels[0].src.length) throw new Error('Area sumber terlalu sedikit: perkecil seleksi atau pilih area lebih kecil');
  if (!levels.every((l) => l.src.length)) levels.length = Math.max(1, levels.findIndex((l) => !l.src.length));

  const rand = rng(seed);
  const iters = (i) => Math.min(6, 3 + i);
  const total = levels.reduce((n, _, i) => n + iters(i), 0);
  let done = 0;
  for (let i = levels.length - 1; i >= 0; i--) {
    const level = levels[i];
    const coarse = levels[i + 1];
    if (coarse) upsample(coarse, level); else onion(level);
    initNearest(level, coarse, rand);
    for (let it = 0; it < iters(i); it++) {
      if (signal?.aborted) throw new DOMException('Dibatalkan', 'AbortError');
      patchMatch(level, it, rand);
      vote(level);
      onProgress(++done / total);
      await tick();
    }
    if (coarse) { coarse.nn = null; coarse.dist = null; }
  }

  // tempel hasil ke gambar asli (campur sesuai alpha seleksi)
  const L = levels[0];
  const sample = (x, y, c) => {
    if (s0 === 1) return L.rgb[((y - wy0) * L.w + (x - wx0)) * 3 + c];
    const fx = Math.min(L.w - 1, Math.max(0, (x - wx0 + 0.5) / s0 - 0.5));
    const fy = Math.min(L.h - 1, Math.max(0, (y - wy0 + 0.5) / s0 - 0.5));
    const x0 = Math.floor(fx); const y0 = Math.floor(fy);
    const x1 = Math.min(L.w - 1, x0 + 1); const y1 = Math.min(L.h - 1, y0 + 1);
    const ax = fx - x0; const ay = fy - y0;
    return (L.rgb[(y0 * L.w + x0) * 3 + c] * (1 - ax) + L.rgb[(y0 * L.w + x1) * 3 + c] * ax) * (1 - ay)
      + (L.rgb[(y1 * L.w + x0) * 3 + c] * (1 - ax) + L.rgb[(y1 * L.w + x1) * 3 + c] * ax) * ay;
  };
  for (let y = wy0; y < wy1; y++) {
    for (let x = wx0; x < wx1; x++) {
      const p = y * width + x;
      const a = fill[p] / 255;
      if (!a) continue;
      for (let c = 0; c < 3; c++) out[p * 4 + c] = data[p * 4 + c] * (1 - a) + sample(x, y, c) * a;
      out[p * 4 + 3] = data[p * 4 + 3] * (1 - a) + 255 * a;
    }
  }
  return out;
}
