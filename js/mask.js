/**
 * Layer mask. Disimpan dalam koordinat lokal layer (ikut bergerak bersama layer):
 *   {image, x, y, scale, enabled} — alpha image = bagian yang DISEMBUNYIKAN; di luar image tetap tampil.
 * Resolusi mask dibatasi MAX_SIDE agar langkah Undo tidak menghabiskan memori.
 */
import { newCanvas, pixels } from './paint.js';
import { selectionMask } from './selection.js';
import { padding } from './shapes.js';
import { apply, boundsOf, layerMatrix } from './transform.js';
import { getActive } from './layers.js';

const MAX_SIDE = 2048;

export const maskEditing = (state) => {
  const layer = getActive(state);
  return !!layer?.mask && layer.mask.enabled !== false && state.maskTarget === layer.id;
};

function blank(left, top, width, height) {
  const scale = Math.max(1, Math.max(width, height) / MAX_SIDE);
  const image = newCanvas(Math.ceil(width / scale), Math.ceil(height / scale));
  return { image, x: left, y: top, scale, enabled: true };
}

/** Context mask dengan koordinat lokal layer (berpusat di tengah layer). */
function localContext({ image, x, y, scale }) {
  const ctx = image.getContext('2d');
  ctx.setTransform(1 / scale, 0, 0, 1 / scale, -x / scale, -y / scale);
  return ctx;
}

function toLocal(ctx, layer) {
  const m = layerMatrix(layer).inverse();
  ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
}

/** Mask baru: dari seleksi (yang di luar seleksi disembunyikan), atau kosong (semua tampil). */
export function createMask(doc, layer) {
  const pad = padding(layer);
  const mask = blank(-layer.width / 2 - pad, -layer.height / 2 - pad, layer.width + pad * 2, layer.height + pad * 2);
  if (doc.selection) {
    const ctx = localContext(mask);
    ctx.fillRect(mask.x, mask.y, mask.image.width * mask.scale, mask.image.height * mask.scale);
    ctx.globalCompositeOperation = 'destination-out';
    toLocal(ctx, layer);
    ctx.drawImage(selectionMask(doc), 0, 0);
  }
  return mask;
}

/** Goresan (buffer seukuran dokumen) ke mask. reveal = memunculkan kembali. */
export function paintMask(layer, buffer, region, { reveal, opacity = 1 }) {
  const old = layer.mask;
  const inverse = layerMatrix(layer).inverse();
  const r = boundsOf([[region.left, region.top], [region.right, region.top], [region.right, region.bottom], [region.left, region.bottom]]
    .map(([x, y]) => apply(inverse, x, y)));
  const box = { left: old.x, top: old.y, right: old.x + old.image.width * old.scale, bottom: old.y + old.image.height * old.scale };
  if (!reveal) {
    // menyembunyikan di luar kotak lama: perbesar kotaknya (maksimal seluas layer)
    box.left = Math.min(box.left, Math.max(r.left, -layer.width / 2));
    box.top = Math.min(box.top, Math.max(r.top, -layer.height / 2));
    box.right = Math.max(box.right, Math.min(r.right, layer.width / 2));
    box.bottom = Math.max(box.bottom, Math.min(r.bottom, layer.height / 2));
  }
  const mask = blank(box.left, box.top, box.right - box.left, box.bottom - box.top);
  const ctx = localContext(mask);
  ctx.drawImage(old.image, old.x, old.y, old.image.width * old.scale, old.image.height * old.scale);
  ctx.globalAlpha = opacity;
  ctx.globalCompositeOperation = reveal ? 'destination-out' : 'source-over';
  toLocal(ctx, layer);
  ctx.drawImage(buffer, 0, 0);
  return { ...layer, mask: { ...mask, enabled: old.enabled } };
}

export function invertMask(mask) {
  const image = newCanvas(mask.image.width, mask.image.height);
  const ctx = image.getContext('2d');
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(mask.image, 0, 0);
  return { ...mask, image };
}

/** Meleburkan mask ke piksel layer gambar. */
export function applyMask(layer) {
  if (layer.type === 'empty') return { ...layer, mask: undefined };
  const bitmap = newCanvas(layer.width, layer.height);
  const ctx = bitmap.getContext('2d');
  ctx.drawImage(pixels(layer), 0, 0);
  const { image, x, y, scale } = layer.mask;
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(image, x + layer.width / 2, y + layer.height / 2, image.width * scale, image.height * scale);
  return { ...layer, bitmap, strokes: [], ox: 0, oy: 0, mask: undefined };
}

/**
 * Mask dari peta sembunyi (alpha 0..255, ukuran mw × mh yang menutup seluruh layer).
 * Mask lama (bila ada) tetap berlaku: bagian yang sudah tersembunyi tetap tersembunyi.
 */
export function maskFromHide(layer, hide, mw, mh) {
  const scale = Math.max(layer.width / mw, layer.height / mh);
  const image = newCanvas(mw, mh);
  const ctx = image.getContext('2d');
  const data = ctx.createImageData(mw, mh);
  for (let p = 0; p < mw * mh; p++) data.data[p * 4 + 3] = hide[p];
  ctx.putImageData(data, 0, 0);
  const mask = { image, x: -layer.width / 2, y: -layer.height / 2, scale, enabled: true };
  const old = layer.mask;
  if (old && old.enabled !== false) {
    ctx.drawImage(old.image, (old.x - mask.x) / scale, (old.y - mask.y) / scale,
      (old.image.width * old.scale) / scale, (old.image.height * old.scale) / scale);
  }
  return mask;
}
