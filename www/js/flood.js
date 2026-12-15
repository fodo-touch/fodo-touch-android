/** Magic Wand: memilih piksel yang warnanya mirip titik ketukan. */
import { newCanvas } from './paint.js';

/** data: RGBA dokumen. Mengembalikan kanvas alpha berisi area terpilih. */
export function floodMask({ data, width, height }, x0, y0, tolerance, contiguous) {
  const count = width * height;
  const start = (y0 * width + x0) * 4;
  const [r, g, b, a] = data.subarray(start, start + 4);
  const similar = (p) => {
    const i = p * 4;
    // piksel transparan dianggap sama, apa pun warna tersembunyinya
    if (a === 0) return data[i + 3] <= tolerance;
    return Math.abs(data[i] - r) <= tolerance && Math.abs(data[i + 1] - g) <= tolerance
      && Math.abs(data[i + 2] - b) <= tolerance && Math.abs(data[i + 3] - a) <= tolerance;
  };
  const picked = new Uint8Array(count);
  if (!contiguous) {
    for (let p = 0; p < count; p++) if (similar(p)) picked[p] = 1;
  } else {
    // isi per baris (scanline) agar tumpukan tetap kecil
    const stack = [y0 * width + x0];
    while (stack.length) {
      let p = stack.pop();
      if (picked[p]) continue;
      const rowStart = p - (p % width);
      const rowEnd = rowStart + width - 1;
      while (p > rowStart && !picked[p - 1] && similar(p - 1)) p--;
      let above = false;
      let below = false;
      for (; p <= rowEnd && !picked[p] && similar(p); p++) {
        picked[p] = 1;
        if (p >= width) {
          const open = !picked[p - width] && similar(p - width);
          if (open && !above) stack.push(p - width);
          above = open;
        }
        if (p < count - width) {
          const open = !picked[p + width] && similar(p + width);
          if (open && !below) stack.push(p + width);
          below = open;
        }
      }
    }
  }
  const canvas = newCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(width, height);
  for (let p = 0; p < count; p++) if (picked[p]) image.data[p * 4 + 3] = 255;
  ctx.putImageData(image, 0, 0);
  return canvas;
}
