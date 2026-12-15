/**
 * Isi Otomatis (perkiraan content-aware): mengisi area seleksi pada layer Gambar
 * dengan tekstur dari sekitarnya. Hasilnya mengubah piksel layer (bisa di-Undo).
 */
import { getActive, isLocked, updateLayer } from '../layers.js';
import { layerMatrix } from '../transform.js';
import { newCanvas, pixels } from '../paint.js';
import { selectionMask } from '../selection.js';
import { inpaint } from '../fill.js';
import { chip, slider } from './controls.js';
import { el } from '../utils.js';

export const fill = {
  expand: 3,
  controller: null,
  progress: 0,

  async run(context) {
    const { store, ui, refresh } = context;
    if (this.controller) return;
    const doc = store.state;
    const layer = getActive(doc);
    if (!doc.selection) { ui.toast('Buat seleksi dulu (Select, Lasso, atau Magic Wand) di area yang ingin diisi'); return; }
    if (!layer || layer.type !== 'image') { ui.toast('Pilih satu layer Gambar'); return; }
    if (isLocked(doc, layer.id)) { ui.toast('Layer terkunci'); return; }
    const { width, height } = layer;
    let source;
    let alpha;
    try {
      const area = newCanvas(width, height);
      const actx = area.getContext('2d', { willReadFrequently: true });
      actx.translate(width / 2, height / 2);
      const m = layerMatrix(layer).inverse();
      actx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
      actx.drawImage(selectionMask(doc), 0, 0);
      const sel = actx.getImageData(0, 0, width, height).data;
      alpha = new Uint8Array(width * height);
      let any = false;
      for (let p = 0; p < alpha.length; p++) { alpha[p] = sel[p * 4 + 3]; if (alpha[p]) any = true; }
      if (!any) { ui.toast('Seleksi berada di luar layer ini'); return; }
      const copy = newCanvas(width, height);
      const cctx = copy.getContext('2d', { willReadFrequently: true });
      cctx.drawImage(pixels(layer), 0, 0);
      source = cctx.getImageData(0, 0, width, height);
      copy.width = copy.height = 0;
    } catch {
      ui.toast('Gagal menyiapkan data: memori perangkat tidak cukup');
      return;
    }
    this.controller = new AbortController();
    this.progress = 0;
    refresh();
    try {
      const data = await inpaint(source, alpha, {
        expand: this.expand,
        signal: this.controller.signal,
        onProgress: (p) => { this.progress = p; if (this.label) this.label.textContent = `Memproses ${Math.round(p * 100)}%`; },
      });
      if (getActive(store.state) !== layer) { ui.toast('Dokumen berubah saat memproses: hasil dibuang'); return; }
      const bitmap = newCanvas(width, height);
      bitmap.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
      store.commit('Isi otomatis', updateLayer(store.state, layer.id, { bitmap, strokes: [], ox: 0, oy: 0 }));
      ui.toast('Selesai. Hasil perkiraan: bila kurang pas, Undo lalu coba seleksi lebih kecil atau ubah "Perluas".');
    } catch (error) {
      if (error.name !== 'AbortError') ui.toast(error.message || 'Gagal mengisi: memori perangkat tidak cukup');
    } finally {
      this.controller = null;
      this.label = null;
      refresh();
    }
  },

  options(context) {
    if (this.controller) {
      return [
        (this.label = el('span', { class: 'hint', 'data-fill': 'progress' }, `Memproses ${Math.round(this.progress * 100)}%`)),
        chip('Batal', () => this.controller?.abort(), { 'data-fill': 'cancel' }),
      ];
    }
    const hasSelection = !!context.store.state?.selection;
    return [
      !hasSelection && el('span', { class: 'hint', 'data-fill': 'hint' }, 'Buat seleksi dulu'),
      slider('Perluas', this.expand, 0, 20, 'px', (v) => { this.expand = v; }),
      chip('Isi sekarang', () => this.run(context), { class: 'chip primary', 'data-fill': 'run' }),
    ];
  },
};
