/**
 * Piksel layer = bitmap dasar (tak pernah diubah) + daftar goresan kecil (patch).
 * Setiap goresan hanya menyimpan area yang disentuh, sehingga Undo tidak menyalin foto utuh.
 * Hasil gabungannya di-cache satu kanvas per layer.
 */
import { apply, boundsOf, layerMatrix } from './transform.js';

const MAX_AREA = 4096 * 4096;
const cache = new Map();

export const newCanvas = (width, height) =>
  Object.assign(document.createElement('canvas'), { width: Math.max(1, width), height: Math.max(1, height) });

function drawStroke(ctx, stroke) {
  ctx.globalAlpha = stroke.opacity;
  ctx.globalCompositeOperation = stroke.mode;
  ctx.drawImage(stroke.image, stroke.x, stroke.y);
}

export function pixels(layer) {
  const { bitmap, strokes = [], ox = 0, oy = 0, width, height } = layer;
  if (!strokes.length && bitmap && !ox && !oy && bitmap.width === width && bitmap.height === height) return bitmap;
  let c = cache.get(layer.id);
  const reusable = c && c.bitmap === bitmap && c.ox === ox && c.oy === oy
    && c.canvas.width === width && c.canvas.height === height
    && c.applied.length <= strokes.length && c.applied.every((s, i) => s === strokes[i]);
  if (!reusable) {
    c = { canvas: newCanvas(width, height), bitmap, ox, oy, applied: [] };
    if (bitmap) c.canvas.getContext('2d').drawImage(bitmap, ox, oy);
    cache.set(layer.id, c);
  }
  const ctx = c.canvas.getContext('2d');
  for (const stroke of strokes.slice(c.applied.length)) {
    ctx.save();
    drawStroke(ctx, stroke);
    ctx.restore();
  }
  c.applied = [...strokes];
  return c.canvas;
}

export function pruneCache(liveIds) {
  for (const id of cache.keys()) if (!liveIds.has(id)) cache.delete(id);
}

export const isPaintable = (layer) => layer?.type === 'image' || layer?.type === 'empty';

/**
 * Menempelkan goresan (buffer seukuran dokumen) ke layer.
 * region: {left, top, right, bottom} area buffer yang terisi. Mengembalikan layer baru atau layer lama.
 */
export function paintOnLayer(layer, buffer, region, { mode = 'source-over', opacity = 1 } = {}) {
  const erasing = mode === 'destination-out';
  if (layer.type === 'empty' && erasing) return layer;
  const base = layer.type === 'empty' ? { ...layer, type: 'image', bitmap: null, ox: 0, oy: 0, strokes: [] } : layer;
  const { width: w, height: h } = base;
  const matrix = layerMatrix(base);
  const inverse = matrix.inverse();
  const r = boundsOf([[region.left, region.top], [region.right, region.top], [region.right, region.bottom], [region.left, region.bottom]]
    .map(([x, y]) => { const p = apply(inverse, x, y); return { x: p.x + w / 2, y: p.y + h / 2 }; }));

  // kotak isi baru: melebar bila kuas melewati tepi layer (penghapus tidak melebarkan)
  let box = { left: 0, top: 0, right: w, bottom: h };
  if (!erasing) {
    const grown = { left: Math.min(0, r.left), top: Math.min(0, r.top), right: Math.max(w, r.right), bottom: Math.max(h, r.bottom) };
    if ((grown.right - grown.left) * (grown.bottom - grown.top) <= MAX_AREA) box = grown;
  }
  const area = {
    left: Math.max(box.left, r.left), top: Math.max(box.top, r.top),
    right: Math.min(box.right, r.right), bottom: Math.min(box.bottom, r.bottom),
  };
  if (area.right <= area.left || area.bottom <= area.top) return layer;

  const image = newCanvas(area.right - area.left, area.bottom - area.top);
  const ctx = image.getContext('2d');
  ctx.translate(-area.left + w / 2, -area.top + h / 2);
  ctx.transform(inverse.a, inverse.b, inverse.c, inverse.d, inverse.e, inverse.f);
  ctx.drawImage(buffer, 0, 0);

  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const center = apply(matrix, (box.left + box.right) / 2 - w / 2, (box.top + box.bottom) / 2 - h / 2);
  const shift = box.left || box.top
    ? (base.strokes || []).map((s) => ({ ...s, x: s.x - box.left, y: s.y - box.top }))
    : (base.strokes || []);
  const next = {
    ...base, width, height, x: center.x, y: center.y,
    ox: (base.ox || 0) - box.left, oy: (base.oy || 0) - box.top,
    strokes: [...shift, { image, x: area.left - box.left, y: area.top - box.top, mode, opacity }],
    // pusat layer bergeser saat melebar: mask harus tetap di tempatnya
    ...(base.mask && { mask: { ...base.mask, x: base.mask.x + w / 2 - (box.left + box.right) / 2, y: base.mask.y + h / 2 - (box.top + box.bottom) / 2 } }),
  };
  return compact(next);
}

/** Bila patch menumpuk terlalu besar, leburkan menjadi bitmap dasar baru. */
function compact(layer) {
  const total = layer.strokes.reduce((sum, s) => sum + s.image.width * s.image.height, 0);
  if (total < layer.width * layer.height * 2) return layer;
  const bitmap = newCanvas(layer.width, layer.height);
  bitmap.getContext('2d').drawImage(pixels(layer), 0, 0);
  return { ...layer, bitmap, ox: 0, oy: 0, strokes: [] };
}
