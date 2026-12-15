/** Opsi bersama alat seleksi (Selection, Lasso, Magic Wand). */
import { getActive } from '../layers.js';
import { editSelection, paintBlocker } from '../operations.js';
import { canFeather, combineSelection, copyToLayer } from '../selection.js';
import { chip, choices, slider } from './controls.js';

export const selectionMode = { value: 'new' };

/** Menerapkan hasil alat seleksi sesuai mode Baru/Tambah/Kurangi/Iris. */
export function commitSelection(store, ui, next, label) {
  const doc = store.state;
  const selection = combineSelection(doc, next, selectionMode.value);
  if (!selection && !doc.selection) { ui.toast('Tidak ada area yang terpilih'); return; }
  store.commit(label, { ...doc, selection });
  if (!selection) ui.toast('Seleksi menjadi kosong');
}

export function selectionOptions({ store, ui, getColor, refresh }) {
  const { selection } = store.state;
  const set = (label, next) => store.commit(label, { ...store.state, selection: next });
  const edit = (label, erase) => {
    const reason = paintBlocker(store.state);
    if (reason) { ui.toast(reason); return; }
    store.commit(label, editSelection(store.state, getColor(), erase));
  };
  const base = [
    ...choices([['new', 'Baru'], ['add', 'Tambah'], ['subtract', 'Kurangi'], ['intersect', 'Iris']],
      selectionMode.value, (v) => { selectionMode.value = v; refresh(); }),
    chip('Semua', () => set('Pilih semua', { type: 'rect', x: 0, y: 0, w: store.state.width, h: store.state.height, inverted: false })),
  ];
  if (!selection) return base;
  const feather = canFeather && slider('Feather', selection.feather || 0, 0, 100, 'px',
    (v) => store.preview({ ...store.state, selection: { ...store.state.selection, feather: v } }));
  feather?.querySelector('input').addEventListener('change', () => store.commit('Feather seleksi', store.state));
  return [
    ...base,
    chip('Balik', () => set('Balik seleksi', { ...selection, inverted: !selection.inverted })),
    chip('Batal pilih', () => set('Batal seleksi', null)),
    feather,
    chip('Isi warna', () => edit('Isi seleksi', false)),
    chip('Hapus isi', () => edit('Hapus isi seleksi', true)),
    chip('Salin ke layer', () => {
      const layer = getActive(store.state);
      if (!layer || layer.type === 'group' || layer.type === 'empty') { ui.toast('Pilih layer yang berisi gambar'); return; }
      store.commit('Salin seleksi ke layer', copyToLayer(store.state, layer));
    }),
  ];
}
