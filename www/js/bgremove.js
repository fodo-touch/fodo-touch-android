/**
 * Hapus latar versi klasik: kunci warna dari warna latar. Hanya cocok untuk latar polos / hampir polos.
 * Murni fungsi piksel (tanpa DOM) supaya mudah diuji.
 */

/** Warna latar = warna paling umum di sepanjang tepi gambar (rata-rata kelompok terbanyak). */
export function estimateBackground({ data, width, height }) {
  const bins = new Map();
  const add = (x, y) => {
    const i = (y * width + x) * 4;
    if (data[i + 3] < 16) return;
    const key = (data[i] >> 4) << 8 | (data[i + 1] >> 4) << 4 | (data[i + 2] >> 4);
    const bin = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    bin.n++; bin.r += data[i]; bin.g += data[i + 1]; bin.b += data[i + 2];
    bins.set(key, bin);
  };
  const ring = Math.min(2, Math.floor(Math.min(width, height) / 2));
  for (let k = 0; k < ring; k++) {
    for (let x = 0; x < width; x++) { add(x, k); add(x, height - 1 - k); }
    for (let y = ring; y < height - ring; y++) { add(k, y); add(width - 1 - k, y); }
  }
  let best = null;
  for (const bin of bins.values()) if (!best || bin.n > best.n) best = bin;
  return best ? [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)] : [255, 255, 255];
}

/** Filter maksimum/rata-rata terpisah (horizontal lalu vertikal) pada peta 8-bit. */
function maxFilter(map, width, height, r) {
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
  pass(map, tmp, width, height, width, 1);
  pass(tmp, out, height, width, 1, width);
  return out;
}

function blur(map, width, height, r) {
  const pass = (src, dst, len, lines, stride, step) => {
    for (let l = 0; l < lines; l++) {
      const base = l * stride;
      let sum = 0;
      const win = (i) => src[base + Math.min(len - 1, Math.max(0, i)) * step];
      for (let k = -r; k <= r; k++) sum += win(k);
      for (let i = 0; i < len; i++) {
        dst[base + i * step] = Math.round(sum / (2 * r + 1));
        sum += win(i + r + 1) - win(i - r);
      }
    }
  };
  const tmp = new Uint8Array(map.length);
  const out = new Uint8Array(map.length);
  pass(map, tmp, width, height, width, 1);
  pass(tmp, out, height, width, 1, width);
  return out;
}

/**
 * Peta "bagian yang disembunyikan" 0..255 (255 = latar penuh).
 * opsi: color [r,g,b], tolerance 0..255, soft (lebar peralihan), edgeOnly (hanya yang tersambung ke tepi),
 * shrink (kikis tepi objek, px), smooth (haluskan tepi, px).
 */
export function hideMap({ data, width, height }, { color, tolerance, soft = 16, edgeOnly = true, shrink = 0, smooth = 0 }) {
  const count = width * height;
  const lo = tolerance;
  const range = Math.max(1, soft);
  const [cr, cg, cb] = color;
  let hide = new Uint8Array(count);
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    if (data[i + 3] < 16) { hide[p] = 255; continue; }
    const d = Math.sqrt(((data[i] - cr) ** 2 + (data[i + 1] - cg) ** 2 + (data[i + 2] - cb) ** 2) / 3);
    const t = (lo + range - d) / range;
    hide[p] = t >= 1 ? 255 : t <= 0 ? 0 : Math.round(t * 255);
  }
  if (edgeOnly) {
    const reached = new Uint8Array(count);
    const queue = new Int32Array(count);
    let head = 0;
    let tail = 0;
    const seed = (p) => { if (hide[p] && !reached[p]) { reached[p] = 1; queue[tail++] = p; } };
    for (let x = 0; x < width; x++) { seed(x); seed((height - 1) * width + x); }
    for (let y = 0; y < height; y++) { seed(y * width); seed(y * width + width - 1); }
    while (head < tail) {
      const p = queue[head++];
      const x = p % width;
      if (x > 0) seed(p - 1);
      if (x < width - 1) seed(p + 1);
      if (p >= width) seed(p - width);
      if (p < count - width) seed(p + width);
    }
    for (let p = 0; p < count; p++) if (!reached[p]) hide[p] = 0;
  }
  if (shrink > 0) hide = maxFilter(hide, width, height, shrink);
  if (smooth > 0) hide = blur(hide, width, height, smooth);
  return hide;
}
