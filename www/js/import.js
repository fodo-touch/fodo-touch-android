import { rememberBlob } from './serialize.js';

/** Decode file gambar menjadi ImageBitmap, dengan batas ukuran demi memori ponsel. */
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_AREA = 4096 * 4096;

export const isSupported = (file) => TYPES.includes(file.type);

export async function decodeImage(file, maxSide) {
  const options = { imageOrientation: 'from-image' };
  let bitmap = await createImageBitmap(file, options);
  const { width, height } = bitmap;
  const scale = Math.min(1, maxSide / Math.max(width, height), Math.sqrt(MAX_AREA / (width * height)));
  if (scale < 1) {
    const small = await createImageBitmap(bitmap, {
      resizeWidth: Math.max(1, Math.round(width * scale)),
      resizeHeight: Math.max(1, Math.round(height * scale)),
      resizeQuality: 'high',
    });
    bitmap.close();
    bitmap = small;
  }
  // salinan di memori: file asli di galeri bisa berubah sebelum proyek disimpan
  else rememberBlob(bitmap, new Blob([await file.arrayBuffer()], { type: file.type }));
  const name = file.name.replace(/\.[^.]+$/, '') || 'Gambar';
  return { bitmap, name, resized: scale < 1, original: `${width}×${height}` };
}
