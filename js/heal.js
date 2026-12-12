/**
 * Healing: area yang disapu diisi tambalan dari sekitarnya, lalu warnanya diratakan
 * dengan tepi (selisih di tepi disebarkan ke dalam, seperti "seamless clone").
 * Ini bukan penghapus objek berbasis AI: cocok untuk noda kecil pada area bertekstur halus.
 */
import { newCanvas } from './paint.js';

export const MAX_HEAL_SIDE = 900;

/** Piksel (dalam kotak) yang menjadi tepi: di luar goresan tetapi menempel padanya. */
function ringOf(inside, w, h) {
  const ring = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (inside[p]) continue;
      const touches = (x > 1 && inside[p - 2]) || (x < w - 2 && inside[p + 2])
        || (y > 1 && inside[p - 2 * w]) || (y < h - 2 && inside[p + 2 * w]);
      if (touches) ring.push(p);
    }
  }
  return ring;
}

/** Mencari pergeseran yang tepinya paling mirip. source: {data, width, height} seluruh dokumen. */
function findOffset(source, box, inside, ring) {
  const { data, width, height } = source;
  const size = Math.max(box.w, box.h);
  const step = Math.max(1, Math.floor(ring.length / 300));
  const covered = [];
  for (let p = 0; p < inside.length; p += 7) if (inside[p]) covered.push(p);
  let best = null;
  for (const distance of [size * 0.75, size * 1.15, size * 1.7]) {
    for (let a = 0; a < 16; a++) {
      const dx = Math.round(Math.cos((a * Math.PI) / 8) * distance);
      const dy = Math.round(Math.sin((a * Math.PI) / 8) * distance);
      if (box.x + dx < 0 || box.y + dy < 0 || box.x + dx + box.w > width || box.y + dy + box.h > height) continue;
      // sumber tidak boleh tumpang tindih dengan area yang diperbaiki, dan harus berisi
      const bad = covered.some((p) => {
        const x = (p % box.w) + dx;
        const y = Math.floor(p / box.w) + dy;
        if (x >= 0 && y >= 0 && x < box.w && y < box.h && inside[y * box.w + x]) return true;
        return data[((box.y + y) * width + box.x + x) * 4 + 3] < 250;
      });
      if (bad) continue;
      let score = 0;
      let used = 0;
      for (let i = 0; i < ring.length; i += step) {
        const x = box.x + (ring[i] % box.w);
        const y = box.y + Math.floor(ring[i] / box.w);
        const t = (y * width + x) * 4;
        const s = ((y + dy) * width + x + dx) * 4;
        for (let c = 0; c < 3; c++) score += (data[t + c] - data[s + c]) ** 2;
        used++;
      }
      score /= used || 1;
      if (!best || score < best.score) best = { dx, dy, score };
    }
  }
  return best;
}

/** Menyebarkan selisih warna tepi ke dalam (persamaan Laplace) pada grid kecil. */
function diffusion(source, box, inside, ring, offset) {
  const { data, width } = source;
  const k = Math.max(1, Math.ceil(Math.max(box.w, box.h) / 96));
  const w = Math.ceil(box.w / k);
  const h = Math.ceil(box.h / k);
  const field = new Float32Array(w * h * 3);
  const weight = new Uint16Array(w * h);
  for (const p of ring) {
    const x = p % box.w;
    const y = Math.floor(p / box.w);
    const t = ((box.y + y) * width + box.x + x) * 4;
    const s = ((box.y + y + offset.dy) * width + box.x + x + offset.dx) * 4;
    const g = Math.floor(y / k) * w + Math.floor(x / k);
    for (let c = 0; c < 3; c++) field[g * 3 + c] += data[t + c] - data[s + c];
    weight[g]++;
  }
  const mean = [0, 0, 0];
  let fixed = 0;
  for (let g = 0; g < w * h; g++) {
    if (!weight[g]) continue;
    for (let c = 0; c < 3; c++) { field[g * 3 + c] /= weight[g]; mean[c] += field[g * 3 + c]; }
    fixed++;
  }
  for (let g = 0; g < w * h; g++) {
    if (!weight[g]) for (let c = 0; c < 3; c++) field[g * 3 + c] = mean[c] / (fixed || 1);
  }
  for (let n = 0; n < 250; n++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const g = y * w + x;
        if (weight[g]) continue;
        for (let c = 0; c < 3; c++) {
          const i = g * 3 + c;
          const left = field[x ? i - 3 : i];
          const right = field[x < w - 1 ? i + 3 : i];
          const up = field[y ? i - w * 3 : i];
          const down = field[y < h - 1 ? i + w * 3 : i];
          field[i] += 1.7 * ((left + right + up + down) / 4 - field[i]);
        }
      }
    }
  }
  // interpolasi bilinear kembali ke resolusi penuh
  return (x, y, c) => {
    const gx = Math.min(w - 1, Math.max(0, (x + 0.5) / k - 0.5));
    const gy = Math.min(h - 1, Math.max(0, (y + 0.5) / k - 0.5));
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = Math.min(w - 1, x0 + 1);
    const y1 = Math.min(h - 1, y0 + 1);
    const at = (px, py) => field[(py * w + px) * 3 + c];
    const top = at(x0, y0) + (at(x1, y0) - at(x0, y0)) * (gx - x0);
    const bottom = at(x0, y1) + (at(x1, y1) - at(x0, y1)) * (gx - x0);
    return top + (bottom - top) * (gy - y0);
  };
}

/**
 * snapshot: kanvas sumber seukuran dokumen. stroke: kanvas goresan (alpha = area perbaikan).
 * Mengembalikan buffer seukuran dokumen berisi hasil perbaikan, atau null bila tak ada sumber.
 */
export function healBuffer(snapshot, stroke, region) {
  const { width, height } = snapshot;
  const margin = 6;
  const x = Math.max(0, region.left - margin);
  const y = Math.max(0, region.top - margin);
  const box = { x, y, w: Math.min(width, region.right + margin) - x, h: Math.min(height, region.bottom + margin) - y };
  // hanya sekeliling area yang dibaca, bukan seluruh dokumen
  const reach = Math.ceil(Math.max(box.w, box.h) * 1.75);
  const wx = Math.max(0, box.x - reach);
  const wy = Math.max(0, box.y - reach);
  const source = snapshot.getContext('2d').getImageData(wx, wy,
    Math.min(width, box.x + box.w + reach) - wx, Math.min(height, box.y + box.h + reach) - wy);
  const local = { ...box, x: box.x - wx, y: box.y - wy };
  const alpha = stroke.getContext('2d').getImageData(box.x, box.y, box.w, box.h).data;
  const inside = new Uint8Array(box.w * box.h);
  for (let p = 0; p < inside.length; p++) inside[p] = alpha[p * 4 + 3] > 8 ? 1 : 0;
  const ring = ringOf(inside, box.w, box.h).filter((p) => {
    const at = ((local.y + Math.floor(p / box.w)) * source.width + local.x + (p % box.w)) * 4;
    return source.data[at + 3] >= 250;
  });
  if (!ring.length) return null;
  const offset = findOffset(source, local, inside, ring);
  if (!offset) return null;
  const correction = diffusion(source, local, inside, ring, offset);

  const result = new ImageData(box.w, box.h);
  for (let p = 0; p < inside.length; p++) {
    if (!inside[p]) continue;
    const px = p % box.w;
    const py = Math.floor(p / box.w);
    const s = ((local.y + py + offset.dy) * source.width + local.x + px + offset.dx) * 4;
    for (let c = 0; c < 3; c++) result.data[p * 4 + c] = source.data[s + c] + correction(px, py, c);
    result.data[p * 4 + 3] = alpha[p * 4 + 3];
  }
  const buffer = newCanvas(width, height);
  buffer.getContext('2d').putImageData(result, box.x, box.y);
  return buffer;
}
