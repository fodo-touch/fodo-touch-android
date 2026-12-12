/**
 * Seleksi dalam koordinat dokumen:
 *   {type:'rect'|'ellipse', x,y,w,h} | {type:'polygon', points, x,y,w,h} | {type:'mask', mask, x,y,w,h}
 * ditambah inverted dan feather (px). Semua operasi memakai selectionMask() (kanvas alpha seukuran dokumen).
 */
import { newCanvas } from './paint.js';
import { drawLayers } from './render.js';
import { addLayer, createImageLayer } from './layers.js';

export const canFeather = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

function shapePath(path, s) {
  const { x, y, w, h } = s;
  if (s.type === 'ellipse') {
    path.moveTo(x + w, y + h / 2);
    path.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (s.type === 'polygon') {
    s.points.forEach((p, i) => path[i ? 'lineTo' : 'moveTo'](p.x, p.y));
    path.closePath();
  } else path.rect(x, y, w, h);
}

const masks = new WeakMap();

export function selectionMask(doc) {
  const s = doc.selection;
  const cached = masks.get(s);
  if (cached && cached.width === doc.width && cached.height === doc.height) return cached;
  let canvas = newCanvas(doc.width, doc.height);
  let ctx = canvas.getContext('2d');
  if (s.type === 'mask') ctx.drawImage(s.mask, 0, 0);
  else {
    ctx.beginPath();
    shapePath(ctx, s);
    ctx.fill('evenodd');
  }
  if (s.feather && canFeather) {
    const soft = newCanvas(doc.width, doc.height);
    const c = soft.getContext('2d');
    c.filter = `blur(${s.feather / 2}px)`;
    c.drawImage(canvas, 0, 0);
    [canvas, ctx] = [soft, c];
    c.filter = 'none';
  }
  if (s.inverted) {
    const flipped = newCanvas(doc.width, doc.height);
    const c = flipped.getContext('2d');
    c.fillRect(0, 0, doc.width, doc.height);
    c.globalCompositeOperation = 'destination-out';
    c.drawImage(canvas, 0, 0);
    canvas = flipped;
  }
  masks.set(s, canvas);
  return canvas;
}

/** Memangkas isi ctx (koordinat dokumen) sesuai seleksi, termasuk tepi halus. */
export function applySelection(ctx, doc) {
  if (!doc.selection) return;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(selectionMask(doc), 0, 0);
  ctx.restore();
}

/** Membuat seleksi dari kanvas alpha; null bila kosong. */
export function selectionFromMask(canvas) {
  const { width, height } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  let left = width; let top = height; let right = -1; let bottom = -1;
  for (let y = 0, i = 3; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (!data[i]) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (right < 0) return null;
  return { type: 'mask', mask: canvas, x: left, y: top, w: right - left + 1, h: bottom - top + 1, inverted: false, feather: 0 };
}

const OPERATIONS = { add: 'source-over', subtract: 'destination-out', intersect: 'destination-in' };

/** Menggabungkan seleksi lama dengan yang baru sesuai mode ('new'|'add'|'subtract'|'intersect'). */
export function combineSelection(doc, next, mode) {
  if (mode === 'new') return next;
  if (!doc.selection) return mode === 'add' ? next : null;
  const canvas = newCanvas(doc.width, doc.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(selectionMask(doc), 0, 0);
  ctx.globalCompositeOperation = OPERATIONS[mode];
  ctx.drawImage(selectionMask({ ...doc, selection: next }), 0, 0);
  return selectionFromMask(canvas);
}

/* Garis tepi untuk seleksi berbasis mask: ditelusuri pada salinan kecil agar ringan. */
const outlines = new WeakMap();

function traceOutline(doc) {
  const k = Math.min(1, 700 / Math.max(doc.width, doc.height));
  const small = newCanvas(Math.round(doc.width * k), Math.round(doc.height * k));
  const ctx = small.getContext('2d');
  ctx.drawImage(selectionMask(doc), 0, 0, small.width, small.height);
  const { width: w, height: h } = small;
  const data = ctx.getImageData(0, 0, w, h).data;
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] >= 128;
  const sx = doc.width / w;
  const sy = doc.height / h;
  const path = new Path2D();
  for (let y = 0; y <= h; y++) {
    for (let x = 0, run = -1; x <= w; x++) {
      const edge = x < w && on(x, y - 1) !== on(x, y);
      if (edge && run < 0) run = x;
      if (!edge && run >= 0) { path.moveTo(run * sx, y * sy); path.lineTo(x * sx, y * sy); run = -1; }
    }
  }
  for (let x = 0; x <= w; x++) {
    for (let y = 0, run = -1; y <= h; y++) {
      const edge = y < h && on(x - 1, y) !== on(x, y);
      if (edge && run < 0) run = y;
      if (!edge && run >= 0) { path.moveTo(x * sx, run * sy); path.lineTo(x * sx, y * sy); run = -1; }
    }
  }
  return path;
}

export function selectionOutline(doc) {
  const s = doc.selection;
  if (s.type === 'mask') {
    if (!outlines.has(s)) outlines.set(s, traceOutline(doc));
    return outlines.get(s);
  }
  const path = new Path2D();
  if (s.inverted) path.rect(0, 0, doc.width, doc.height);
  shapePath(path, s);
  return path;
}

export function selectionBounds(doc) {
  const s = doc.selection;
  if (!s || s.inverted) return { left: 0, top: 0, right: doc.width, bottom: doc.height };
  const pad = (s.feather || 0) * 2;
  return {
    left: Math.max(0, Math.floor(s.x - pad)), top: Math.max(0, Math.floor(s.y - pad)),
    right: Math.min(doc.width, Math.ceil(s.x + s.w + pad)), bottom: Math.min(doc.height, Math.ceil(s.y + s.h + pad)),
  };
}

/** Buffer seukuran dokumen yang terisi warna/gradien di dalam seleksi. */
export function fillBuffer(doc, style) {
  const buffer = newCanvas(doc.width, doc.height);
  const ctx = buffer.getContext('2d');
  ctx.fillStyle = typeof style === 'function' ? style(ctx) : style;
  ctx.fillRect(0, 0, doc.width, doc.height);
  applySelection(ctx, doc);
  return buffer;
}

/** Menyalin isi layer di dalam seleksi menjadi layer baru. */
export function copyToLayer(doc, layer) {
  const box = selectionBounds(doc);
  const canvas = newCanvas(box.right - box.left, box.bottom - box.top);
  const ctx = canvas.getContext('2d');
  ctx.translate(-box.left, -box.top);
  drawLayers(ctx, [{ ...layer, visible: true, opacity: 1, blend: 'source-over', clip: false }]);
  applySelection(ctx, doc);
  const copy = createImageLayer(doc, canvas, `${layer.name} (seleksi)`);
  return addLayer(doc, { ...copy, scaleX: 1, scaleY: 1, x: box.left + canvas.width / 2, y: box.top + canvas.height / 2 });
}
