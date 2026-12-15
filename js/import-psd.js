/**
 * PSD -> dokumen Fodo Touch. Setiap layer PSD menjadi layer Gambar yang bisa diedit;
 * grup, opacity, blend, visibilitas, clipping, dan layer mask dipertahankan.
 */
import { readPsd, layerRgba, compositeRgba, PsdError } from './psd.js';
import { createDocument, createGroup, createImageLayer, createImageLayerAt, addLayer } from './layers.js';
import { newCanvas } from './paint.js';

export const isPsdFile = (file) => /\.psd$/i.test(file.name) || file.type === 'image/vnd.adobe.photoshop' || file.type === 'application/x-photoshop';

const BLEND = {
  'norm': 'source-over', 'pass': 'source-over', 'mul ': 'multiply', 'scrn': 'screen', 'over': 'overlay', 'dark': 'darken', 'lite': 'lighten',
  'sLit': 'soft-light', 'hLit': 'hard-light', 'diff': 'difference', 'smud': 'exclusion', 'div ': 'color-dodge', 'idiv': 'color-burn',
  'lddg': 'lighter', 'hue ': 'hue', 'sat ': 'saturation', 'colr': 'color', 'lum ': 'luminosity',
};

async function toBitmap(rgba, w, h) {
  const canvas = newCanvas(w, h);
  canvas.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
  const bitmap = await createImageBitmap(canvas);
  canvas.width = canvas.height = 0;
  return bitmap;
}

/** Mask PSD (255 = tampil) menjadi mask Fodo Touch (alpha = bagian yang disembunyikan), seukuran layer. */
function toMask(rec) {
  const m = rec.maskInfo;
  if (!rec.maskData || !m) return null;
  const mw = m.right - m.left;
  const mh = m.bottom - m.top;
  const scale = Math.max(1, Math.max(rec.width, rec.height) / 2048);
  const w = Math.max(1, Math.ceil(rec.width / scale));
  const h = Math.max(1, Math.ceil(rec.height / scale));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const dy = Math.min(rec.height - 1, Math.floor(y * scale)) + rec.top - m.top;
    for (let x = 0; x < w; x++) {
      const dx = Math.min(rec.width - 1, Math.floor(x * scale)) + rec.left - m.left;
      let value = dx >= 0 && dy >= 0 && dx < mw && dy < mh ? rec.maskData[dy * mw + dx] : m.defaultColor;
      if (m.invert) value = 255 - value;
      out[(y * w + x) * 4 + 3] = 255 - value;
    }
  }
  const image = newCanvas(w, h);
  image.getContext('2d').putImageData(new ImageData(out, w, h), 0, 0);
  return { image, x: -rec.width / 2, y: -rec.height / 2, scale, enabled: !m.disabled };
}

export async function psdToDocument(file) {
  let psd;
  try { psd = await readPsd(await file.arrayBuffer()); }
  catch (error) {
    if (error instanceof PsdError) throw error;
    throw new PsdError('File PSD tidak bisa dibaca (rusak atau format tidak umum)');
  }
  let state = createDocument(psd.width, psd.height);
  const report = { ...psd.stats, layers: 0, flattened: false, mode: psd.mode, depth: psd.depth };
  const stats = report;

  const build = async (rec) => {
    const bitmap = await toBitmap(layerRgba(rec, psd.mode), rec.width, rec.height);
    const blend = BLEND[rec.blend] || 'source-over';
    if (!BLEND[rec.blend]) stats.blend++;
    const layer = createImageLayerAt(rec.name || 'Layer', bitmap, rec, {
      opacity: rec.opacity, visible: rec.visible, blend, clip: rec.clip,
    });
    const mask = toMask(rec);
    if (mask) layer.mask = mask;
    stats.layers++;
    return layer;
  };

  if (!psd.tree.length && psd.composite) {
    const bitmap = await toBitmap(compositeRgba(psd), psd.width, psd.height);
    state = addLayer(state, createImageLayer(state, bitmap, 'Latar'));
    report.flattened = true;
  } else {
    const layers = [];
    for (const node of psd.tree) {
      if (node.kind === 'group') {
        const children = [];
        for (const child of node.children) children.push(await build(child));
        if (!children.length) continue;
        layers.push(createGroup(node.name || 'Grup', children, {
          opacity: node.opacity, visible: node.visible, collapsed: node.collapsed, blend: BLEND[node.blend] || 'source-over',
        }));
      } else layers.push(await build(node));
    }
    if (!layers.length) throw new PsdError('PSD ini tidak berisi layer piksel yang bisa dibuka');
    state = { ...state, layers, activeId: layers.at(-1).id };
  }
  const name = file.name.replace(/\.[^.]+$/, '') || 'PSD';
  return { state, name, report };
}

/** Ringkasan untuk toast: hal yang tidak bisa dibawa apa adanya. */
export function psdNotes({ text, effects, adjustment, blend, nested, smart, flattened, depth }) {
  const notes = [];
  if (flattened) notes.push('file ini tidak berisi layer (sudah diratakan)');
  if (text) notes.push(`${text} layer teks menjadi piksel`);
  if (smart) notes.push(`${smart} smart object menjadi piksel`);
  if (effects) notes.push(`efek layer (${effects}) tidak ikut`);
  if (adjustment) notes.push(`${adjustment} layer penyesuaian dilewati`);
  if (blend) notes.push(`${blend} mode blend diganti Normal`);
  if (nested) notes.push('grup bersarang diratakan');
  if (depth === 16) notes.push('16 bit dikonversi ke 8 bit');
  return notes;
}
