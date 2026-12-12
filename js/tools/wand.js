import { floodMask } from '../flood.js';
import { sampleDocument } from '../sample.js';
import { selectionFromMask } from '../selection.js';
import { getActive } from '../layers.js';
import { commitSelection, selectionOptions } from './selection-common.js';
import { chip, slider } from './controls.js';

export const wand = {
  tolerance: 32,
  contiguous: true,
  sampleAll: true,

  up({ store, ui, refresh }, e) {
    if (e.moved) return;
    const doc = store.state;
    const x = Math.floor(e.doc.x);
    const y = Math.floor(e.doc.y);
    if (x < 0 || y < 0 || x >= doc.width || y >= doc.height) return;
    const type = getActive(doc)?.type;
    if (!this.sampleAll && (!type || type === 'group')) { ui.toast('Pilih satu layer, atau nyalakan "Semua layer"'); return; }
    try {
      const source = sampleDocument(doc, this.sampleAll);
      const pixels = source.getContext('2d').getImageData(0, 0, doc.width, doc.height);
      const next = selectionFromMask(floodMask(pixels, x, y, this.tolerance, this.contiguous));
      if (next) commitSelection(store, ui, next, 'Magic Wand');
    } catch {
      ui.toast('Gagal memilih: memori perangkat tidak cukup');
    }
    refresh();
  },

  options(context) {
    const { refresh } = context;
    return [
      slider('Toleransi', this.tolerance, 0, 255, '', (v) => { this.tolerance = v; }),
      chip('Menyambung', () => { this.contiguous = !this.contiguous; refresh(); }, { 'aria-pressed': String(this.contiguous) }),
      chip('Semua layer', () => { this.sampleAll = !this.sampleAll; refresh(); }, { 'aria-pressed': String(this.sampleAll) }),
      ...selectionOptions(context),
    ];
  },
};
