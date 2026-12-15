/** Operasi dokumen lintas layer: crop, rasterisasi, edit piksel dengan seleksi. */
import { newCanvas, isPaintable, paintOnLayer } from './paint.js';
import { drawVector, padding } from './shapes.js';
import { fillBuffer, selectionBounds } from './selection.js';
import { getActive, isLocked, locate, updateLayer } from './layers.js';

/** Alasan layer aktif tidak bisa dilukis, atau null bila bisa. */
export function paintBlocker(state, forMask = false) {
  const layer = getActive(state);
  if (!layer) return 'Pilih layer dulu';
  if (layer.type === 'group') return 'Pilih satu layer di dalam grup';
  if (!isPaintable(layer) && !forMask) return 'Rasterisasi layer ini dulu (tab Properti), atau pilih layer lain';
  if (isLocked(state, layer.id)) return 'Layer terkunci';
  if (!layer.visible || locate(state, layer.id).parent?.visible === false) return 'Layer tersembunyi';
  return null;
}

/** Mengisi atau menghapus area seleksi pada layer aktif. Mengembalikan state baru. */
export function editSelection(state, color, erase = false) {
  const layer = getActive(state);
  const next = paintOnLayer(layer, fillBuffer(state, color), selectionBounds(state),
    { mode: erase ? 'destination-out' : 'source-over' });
  return next === layer ? state : updateLayer(state, layer.id, next);
}

/** Dokumen baru seluas kotak crop. Piksel di luar area tetap tersimpan di layer. */
export function cropDocument(state, { x, y, w, h }) {
  const shift = (l) => (l.children ? { ...l, children: l.children.map(shift) } : { ...l, x: l.x - x, y: l.y - y });
  return { ...state, width: w, height: h, selection: null, layers: state.layers.map(shift) };
}

/** Mengubah teks/shape/warna menjadi layer gambar agar bisa dilukis. */
export function rasterizeLayer(layer) {
  const pad = padding(layer);
  const width = Math.ceil(layer.width + pad * 2);
  const height = Math.ceil(layer.height + pad * 2);
  const canvas = newCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.translate(width / 2, height / 2);
  if (layer.type === 'fill') {
    ctx.fillStyle = layer.color;
    ctx.fillRect(-width / 2, -height / 2, width, height);
  } else drawVector(ctx, layer);
  const { id, name, visible, locked, opacity, blend, mask, clip, effects, x, y, scaleX, scaleY, rotation, skewX, skewY } = layer;
  return {
    id, name, visible, locked, opacity, blend, mask, clip, effects, x, y, scaleX, scaleY, rotation, skewX, skewY,
    type: 'image', bitmap: canvas, width, height,
  };
}
