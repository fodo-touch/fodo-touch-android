/** Salinan piksel seukuran dokumen untuk dibaca alat (wand, clone, healing). */
import { newCanvas } from './paint.js';
import { drawLayers } from './render.js';
import { getActive } from './layers.js';

/** all = hasil gabungan semua layer; selain itu hanya layer aktif (opacity penuh). */
export function sampleDocument(doc, all, raw = false) {
  const canvas = newCanvas(doc.width, doc.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const layer = getActive(doc);
  if (all) drawLayers(ctx, doc.layers);
  else if (layer && layer.type !== 'group') {
    drawLayers(ctx, [{
      ...layer, visible: true, opacity: 1, blend: 'source-over', clip: false,
      // raw: piksel asli (untuk clone/healing, agar penyesuaian tidak diterapkan dua kali)
      ...(raw && { adjust: undefined, filter: undefined, effects: undefined }),
    }]);
  }
  return canvas;
}
