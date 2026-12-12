/**
 * Dokumen <-> bentuk yang bisa disimpan. Setiap layer gambar menjadi satu blob
 * (goresan kuas dilebur). Riwayat Undo tidak ikut disimpan.
 */
import { pixels, newCanvas } from './paint.js';

/** Blob yang sudah pernah dibuat, agar gambar yang tak berubah tidak dikodekan ulang. */
const blobs = new WeakMap();

/** Menyimpan salinan file asli sebagai sumber blob (hemat ruang untuk JPG). */
export const rememberBlob = (bitmap, blob) => blobs.set(bitmap, blob);

const toBlob = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Gagal mengodekan gambar'))), 'image/png');
});

function encode(layer) {
  const key = layer.strokes?.length ? layer.strokes : layer.bitmap;
  if (key && blobs.has(key)) return Promise.resolve(blobs.get(key));
  let source = pixels(layer);
  if (!source.toBlob) {
    const canvas = newCanvas(source.width, source.height);
    canvas.getContext('2d').drawImage(source, 0, 0);
    source = canvas;
  }
  // toBlob mengambil salinan saat dipanggil, jadi edit berikutnya tidak ikut
  const promise = toBlob(source);
  return key ? promise.then((blob) => { blobs.set(key, blob); return blob; }) : promise;
}

/** Kanvas mask (layer atau seleksi) dikodekan PNG; blob lama dipakai ulang. */
async function packCanvas(canvas) {
  if (!blobs.has(canvas)) blobs.set(canvas, await toBlob(canvas));
  return blobs.get(canvas);
}

/** Dikembalikan sebagai kanvas karena mask bisa diedit lagi. */
async function unpackCanvas(blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = newCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  blobs.set(canvas, blob);
  return canvas;
}

async function packLayer(layer) {
  if (layer.children) return { ...layer, children: await Promise.all(layer.children.map(packLayer)) };
  const { mask } = layer;
  const encoded = mask && packCanvas(mask.image);
  let record = { ...layer };
  if (layer.type === 'image') {
    const blob = encode(layer);
    const { bitmap, strokes, ox, oy, ...rest } = layer;
    record = { ...rest, blob: await blob };
  }
  if (mask) record.mask = { ...mask, image: await encoded };
  return record;
}

async function unpackLayer(record) {
  if (record.children) return { ...record, children: await Promise.all(record.children.map(unpackLayer)) };
  let layer = { ...record };
  if (record.type === 'image') {
    const { blob, ...rest } = record;
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    rememberBlob(bitmap, blob);
    layer = { ...rest, bitmap };
  }
  if (record.mask) layer.mask = { ...record.mask, image: await unpackCanvas(record.mask.image) };
  return layer;
}

export async function packState(state) {
  const layers = Promise.all(state.layers.map(packLayer));
  const selection = state.selection?.mask
    ? { ...state.selection, mask: await packCanvas(state.selection.mask) }
    : state.selection;
  return { ...state, selection, layers: await layers };
}

export async function unpackState(packed) {
  const selection = packed.selection?.mask
    ? { ...packed.selection, mask: await unpackCanvas(packed.selection.mask) }
    : packed.selection;
  return { ...packed, selection, layers: await Promise.all(packed.layers.map(unpackLayer)) };
}
