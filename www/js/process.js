/**
 * Adjustments dan filter non-destruktif. Piksel asli layer tidak diubah; hasil olahan di-cache.
 *   layer.adjust = {exposure: 20, ...}  hanya nilai yang tidak netral
 *   layer.filter = {id: 'vintage', amount: 100}
 */
import { newCanvas, pixels } from './paint.js';

export const canBlur = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

const r = (id, label, min = -100, max = 100, neutral = 0) => ({ id, label, min, max, neutral });

export const ADJUSTMENTS = [
  ['Cahaya', [r('exposure', 'Exposure'), r('brightness', 'Brightness'), r('contrast', 'Contrast'), r('highlights', 'Highlights'), r('shadows', 'Shadows'), r('whites', 'Whites'), r('blacks', 'Blacks'), r('gamma', 'Gamma', 10, 300, 100)]],
  ['Warna', [r('temperature', 'Temperature'), r('tint', 'Tint'), r('hue', 'Hue', -180, 180), r('saturation', 'Saturation'), r('vibrance', 'Vibrance')]],
  ['Detail & efek', [r('sharpness', 'Sharpness', 0), r('blur', 'Blur', 0), r('grayscale', 'Grayscale', 0), r('sepia', 'Sepia', 0), r('invert', 'Invert', 0), r('vignette', 'Vignette', 0)]],
];

const SPECS = ADJUSTMENTS.flatMap(([, list]) => list);

/** Filter = resep adjustment siap pakai; kekuatannya bisa diatur. */
export const FILTERS = [
  ['vivid', 'Cerah', { contrast: 15, vibrance: 45, saturation: 10 }],
  ['warm', 'Hangat', { temperature: 40, tint: 5, vibrance: 10 }],
  ['cool', 'Sejuk', { temperature: -40, contrast: 8 }],
  ['fade', 'Pudar', { contrast: -25, blacks: 45, saturation: -20 }],
  ['vintage', 'Vintage', { sepia: 40, contrast: -10, blacks: 25, temperature: 10, vignette: 40 }],
  ['drama', 'Dramatis', { contrast: 35, highlights: -30, shadows: 25, blacks: -20, saturation: -10, vignette: 35 }],
  ['mono', 'Hitam Putih', { grayscale: 100, contrast: 10 }],
  ['noir', 'Noir', { grayscale: 100, contrast: 45, blacks: -30, vignette: 55 }],
];

/** Nilai akhir (filter + slider), atau null bila layer tidak diubah. */
export function effectiveValues(layer) {
  const recipe = layer.filter && FILTERS.find(([id]) => id === layer.filter.id)?.[2];
  const values = {};
  let any = false;
  for (const { id, min, max, neutral } of SPECS) {
    const own = (layer.adjust?.[id] ?? neutral) - neutral;
    const fromFilter = recipe?.[id] ? (recipe[id] * layer.filter.amount) / 100 : 0;
    values[id] = Math.min(max, Math.max(min, neutral + own + fromFilter));
    if (values[id] !== neutral) any = true;
  }
  return any ? values : null;
}

export const isAdjusted = (layer) => !!(layer?.adjust || layer?.filter) && !!effectiveValues(layer);

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Cahaya & warna per piksel, langsung pada ImageData. */
export function processPixels(data, v) {
  const gain = 2 ** (v.exposure / 50);
  const contrast = 1 + (v.contrast / 100) * (v.contrast > 0 ? 1 : 0.8);
  const power = 100 / v.gamma;
  const shift = [v.temperature * 0.0018 + v.tint * 0.0008, -v.tint * 0.0016, -v.temperature * 0.0018 + v.tint * 0.0008];
  const lut = shift.map((s) => Uint8ClampedArray.from({ length: 256 }, (_, i) => {
    let x = (i / 255) * gain + v.brightness * 0.004 + s;
    x = (x - 0.5) * contrast + 0.5;
    return 255 * clamp01(x) ** power;
  }));
  // highlights/shadows/whites/blacks bergantung pada terang piksel
  const tone = Float32Array.from({ length: 256 }, (_, i) => {
    const l = i / 255;
    return 0.765 * (v.highlights * l * l + v.whites * l ** 4 + v.shadows * (1 - l) ** 2 + v.blacks * (1 - l) ** 4);
  });
  const toned = !!(v.highlights || v.shadows || v.whites || v.blacks);
  const rad = (v.hue * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const m = [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
  ];
  const sat = 1 + v.saturation / 100;
  const vib = v.vibrance / 100;
  const gray = v.grayscale / 100;
  const sepia = v.sepia / 100;
  const invert = v.invert / 100;
  const colored = !!(v.hue || v.saturation || v.vibrance || gray || sepia || invert);

  for (let i = 0; i < data.length; i += 4) {
    let red = lut[0][data[i]];
    let green = lut[1][data[i + 1]];
    let blue = lut[2][data[i + 2]];
    if (toned) {
      const d = tone[(red * 54 + green * 183 + blue * 19) >> 8];
      red += d; green += d; blue += d;
    }
    if (colored) {
      if (v.hue) {
        const a = red; const b = green; const e = blue;
        red = m[0] * a + m[1] * b + m[2] * e;
        green = m[3] * a + m[4] * b + m[5] * e;
        blue = m[6] * a + m[7] * b + m[8] * e;
      }
      if (v.saturation || vib) {
        const luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
        let k = sat;
        // vibrance menaikkan warna yang masih kusam lebih banyak
        if (vib) k *= 1 + vib * (1 - clamp01((Math.max(red, green, blue) - Math.min(red, green, blue)) / 255));
        red = luma + (red - luma) * k;
        green = luma + (green - luma) * k;
        blue = luma + (blue - luma) * k;
      }
      if (gray) {
        const luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
        red += (luma - red) * gray; green += (luma - green) * gray; blue += (luma - blue) * gray;
      }
      if (sepia) {
        const a = red; const b = green; const e = blue;
        red += (0.393 * a + 0.769 * b + 0.189 * e - a) * sepia;
        green += (0.349 * a + 0.686 * b + 0.168 * e - b) * sepia;
        blue += (0.272 * a + 0.534 * b + 0.131 * e - e) * sepia;
      }
      if (invert) {
        red += (255 - 2 * red) * invert; green += (255 - 2 * green) * invert; blue += (255 - 2 * blue) * invert;
      }
    }
    data[i] = red; data[i + 1] = green; data[i + 2] = blue;
  }
}

function vignette(data, width, height, amount) {
  const k = (amount / 100) * 0.85;
  for (let y = 0, i = 0; y < height; y++) {
    const dy = ((y + 0.5) / height) * 2 - 1;
    for (let x = 0; x < width; x++, i += 4) {
      const dx = ((x + 0.5) / width) * 2 - 1;
      const d = clamp01((Math.sqrt((dx * dx + dy * dy) / 2) - 0.3) / 0.7);
      const f = 1 - k * d * d * (3 - 2 * d);
      data[i] *= f; data[i + 1] *= f; data[i + 2] *= f;
    }
  }
}

/** Blur dengan tepi diperpanjang agar pinggir foto tidak menjadi transparan. */
function blurred(source, radius) {
  const { width: w, height: h } = source;
  const pad = Math.ceil(radius * 2);
  const wide = newCanvas(w + pad * 2, h + pad * 2);
  const c = wide.getContext('2d');
  c.drawImage(source, pad, pad);
  c.drawImage(source, 0, 0, w, 1, pad, 0, w, pad);
  c.drawImage(source, 0, h - 1, w, 1, pad, h + pad, w, pad);
  c.drawImage(wide, pad, 0, 1, h + pad * 2, 0, 0, pad, h + pad * 2);
  c.drawImage(wide, w + pad - 1, 0, 1, h + pad * 2, w + pad, 0, pad, h + pad * 2);
  const out = newCanvas(w, h);
  const o = out.getContext('2d', { willReadFrequently: true });
  o.filter = `blur(${radius}px)`;
  o.drawImage(wide, -pad, -pad);
  o.filter = 'none';
  return out;
}

/** Mengolah gambar sumber pada skala tertentu (1 = resolusi penuh). */
export function renderAdjusted(source, values, level) {
  const width = Math.max(1, Math.round(source.width * level));
  const height = Math.max(1, Math.round(source.height * level));
  let canvas = newCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(source, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height);
  processPixels(image.data, values);
  if (values.vignette) vignette(image.data, width, height, values.vignette);
  ctx.putImageData(image, 0, 0);
  if (values.sharpness && canBlur) {
    const soft = blurred(canvas, Math.max(0.6, 1.2 * level)).getContext('2d').getImageData(0, 0, width, height).data;
    const sharp = ctx.getImageData(0, 0, width, height);
    const k = (values.sharpness / 100) * 1.5;
    for (let i = 0; i < soft.length; i += 4) {
      for (let c = 0; c < 3; c++) sharp.data[i + c] += (sharp.data[i + c] - soft[i + c]) * k;
    }
    ctx.putImageData(sharp, 0, 0);
  }
  if (values.blur && canBlur) {
    canvas = blurred(canvas, (values.blur / 100) * Math.max(source.width, source.height) * 0.02 * level);
  }
  return canvas;
}

/* ---------- Cache ---------- */
const cache = new Map(); // id layer -> Map(level -> hasil)
let draft = false;

/** Selama slider digeser, pakai resolusi rendah agar tetap lancar. */
export const setDraft = (on) => { draft = on; };

/** Kanvas hasil olahan; needed = skala tampil yang dibutuhkan (0..1). */
export function adjustedSource(layer, needed = 1) {
  const values = effectiveValues(layer);
  const area = layer.width * layer.height;
  let level = area <= 1e6 ? 1 : [0.125, 0.25, 0.5].find((s) => s >= needed - 0.01) || 1;
  if (draft) while (area * level * level > 1.2e6) level /= 2;
  const sig = JSON.stringify(values);
  if (!cache.has(layer.id)) cache.set(layer.id, new Map());
  const levels = cache.get(layer.id);
  const hit = levels.get(level);
  if (hit && hit.sig === sig && hit.bitmap === layer.bitmap && hit.strokes === layer.strokes
    && hit.width === layer.width && hit.height === layer.height) return hit.canvas;
  const canvas = renderAdjusted(pixels(layer), values, level);
  levels.set(level, { sig, canvas, bitmap: layer.bitmap, strokes: layer.strokes, width: layer.width, height: layer.height });
  return canvas;
}

export function pruneAdjusted(liveIds) {
  for (const id of cache.keys()) if (!liveIds.has(id)) cache.delete(id);
}

/** "Terapkan": meleburkan penyesuaian ke piksel layer. */
export function bakeAdjustments(layer) {
  const bitmap = renderAdjusted(pixels(layer), effectiveValues(layer), 1);
  return { ...layer, bitmap, strokes: [], ox: 0, oy: 0, adjust: undefined, filter: undefined };
}
