import { addLayer, allLayers, createTextLayer, isLocked, updateLayer } from '../layers.js';
import { FONTS, fitText } from '../shapes.js';
import { customFonts } from '../fonts.js';
import { openFontManager } from '../fontdialog.js';
import { toLayerPoint } from '../transform.js';
import { openDialog, field } from '../ui.js';
import { el } from '../utils.js';

export async function editTextDialog(initial = '') {
  const input = el('textarea', { rows: '4', maxlength: '2000', 'aria-label': 'Isi teks', placeholder: 'Ketik di sini' });
  input.value = initial;
  const promise = openDialog({ title: initial ? 'Ubah teks' : 'Teks baru', body: field('Teks', input), confirm: 'Simpan' });
  input.focus();
  return (await promise) && input.value.trim() ? input.value : null;
}

/** Ketuk area kosong: teks baru. Ketuk teks yang ada: ubah isinya. */
export const text = {
  font: 'sans-serif',

  options() {
    const list = [...FONTS, ...customFonts().map((f) => [f, f])];
    if (!list.some(([v]) => v === this.font)) this.font = 'sans-serif';
    const select = el('select', { 'aria-label': 'Font teks baru', 'data-text-font': '', onchange: (e) => { this.font = e.target.value; } },
      ...list.map(([v, name]) => el('option', { value: v }, name)));
    select.value = this.font;
    return [select, el('button', { type: 'button', class: 'chip', 'data-open-fonts': '', onclick: () => openFontManager() }, 'Tambah font…')];
  },

  async up({ store, ui, getColor }, e) {
    if (e.moved) return;
    const existing = allLayers(store.state.layers).reverse()
      .find((l) => l.type === 'text' && l.visible && toLayerPoint(l, e.doc));
    if (existing) {
      store.select(existing.id);
      if (isLocked(store.state, existing.id)) { ui.toast('Layer terkunci'); return; }
      const value = await editTextDialog(existing.text);
      if (value && value !== existing.text) {
        store.commit('Ubah teks', updateLayer(store.state, existing.id, fitText({ ...existing, text: value })));
      }
      return;
    }
    const point = e.doc;
    const value = await editTextDialog();
    if (!value) return;
    const layer = fitText({ ...createTextLayer(store.state, value, point, getColor()), font: this.font });
    store.commit('Tambah teks', addLayer(store.state, layer));
  },
};
