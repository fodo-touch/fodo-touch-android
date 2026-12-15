/** Panel Adjust: filter siap pakai dan slider non-destruktif untuk layer gambar. */
import { $, el } from './utils.js';
import { getActive, isLocked, updateLayer } from './layers.js';
import { pixels, newCanvas } from './paint.js';
import {
  ADJUSTMENTS, FILTERS, bakeAdjustments, canBlur, effectiveValues, isAdjusted, processPixels, setDraft,
} from './process.js';
import { toast } from './ui.js';

const thumbs = new WeakMap();

/** Cuplikan kecil layer dengan tiap filter. */
function filterThumbs(layer) {
  const key = layer.strokes?.length ? layer.strokes : layer.bitmap;
  if (thumbs.has(key)) return thumbs.get(key);
  const source = pixels(layer);
  const k = 64 / Math.max(source.width, source.height);
  const small = newCanvas(Math.round(source.width * k), Math.round(source.height * k));
  const ctx = small.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, small.width, small.height);
  const original = ctx.getImageData(0, 0, small.width, small.height);
  const urls = { '': small.toDataURL() };
  for (const [id] of FILTERS) {
    const image = new ImageData(new Uint8ClampedArray(original.data), small.width, small.height);
    processPixels(image.data, effectiveValues({ filter: { id, amount: 100 } }));
    ctx.putImageData(image, 0, 0);
    urls[id] = small.toDataURL();
  }
  thumbs.set(key, urls);
  return urls;
}

export function createAdjustPanel({ store, view }) {
  const root = $('#tab-adjust');
  let dragging = false;

  const patch = (id, changes) => updateLayer(store.state, id, changes);

  function finish(label) {
    if (!dragging) return;
    dragging = false;
    setDraft(false);
    store.commit(label, store.state);
    view.refresh(); // gambar ulang dalam resolusi penuh
  }

  function slider(text, value, min, max, apply, historyLabel, off) {
    const out = el('span', {}, String(value));
    const input = el('input', {
      type: 'range', min: String(min), max: String(max), value: String(value), disabled: off, 'aria-label': text,
      oninput: (e) => {
        dragging = true;
        setDraft(true);
        out.textContent = e.target.value;
        store.preview(apply(Number(e.target.value)));
      },
      onchange: () => finish(historyLabel),
      onpointercancel: () => finish(historyLabel),
    });
    return el('label', { class: 'adjust-item' }, text, out, input);
  }

  function render() {
    const layer = getActive(store.state);
    if (!layer || layer.type !== 'image') {
      root.replaceChildren(el('p', { class: 'note' }, !layer ? 'Pilih layer gambar untuk mengatur warna dan filter.'
        : layer.type === 'empty' ? 'Layer ini belum berisi gambar.'
          : layer.type === 'group' ? 'Adjustments berlaku per layer. Pilih satu layer gambar di dalam grup.'
            : 'Adjustments hanya untuk layer gambar. Rasterisasi layer ini lewat tab Properti.'));
      return;
    }
    const off = isLocked(store.state, layer.id);
    const urls = filterThumbs(layer);
    const current = layer.filter?.id || '';
    const filters = el('div', { class: 'filter-strip' }, ...[['', 'Asli'], ...FILTERS].map(([id, name]) => el('button', {
      type: 'button', class: 'filter', disabled: off, 'aria-pressed': String(id === current),
      onclick: () => {
        if (id === current) return;
        store.commit(id ? `Filter ${name}` : 'Hapus filter', patch(layer.id, { filter: id ? { id, amount: 100 } : undefined }));
      },
    }, el('img', { src: urls[id], alt: '' }), name)));

    const values = (spec) => layer.adjust?.[spec.id] ?? spec.neutral;
    const adjustSlider = (spec) => slider(spec.label, values(spec), spec.min, spec.max, (v) => {
      const adjust = { ...getActive(store.state).adjust, [spec.id]: v };
      if (v === spec.neutral) delete adjust[spec.id];
      return patch(layer.id, { adjust: Object.keys(adjust).length ? adjust : undefined });
    }, spec.label, off);

    const changed = isAdjusted(layer);
    // tahan untuk melihat asli: hanya tampilan, tidak masuk riwayat
    let before = null;
    const release = () => { if (before) { store.preview(before); before = null; } };
    const compare = el('button', {
      type: 'button', class: 'btn small', disabled: !changed,
      onpointerdown: () => { before = store.state; store.preview(patch(layer.id, { adjust: undefined, filter: undefined })); },
      onpointerup: release, onpointerleave: release, onpointercancel: release,
      oncontextmenu: (e) => e.preventDefault(),
    }, 'Tahan: lihat asli');

    const spatial = ['blur', 'sharpness'];
    root.replaceChildren(
      el('div', { class: 'adjust-actions' }, compare,
        el('button', {
          type: 'button', class: 'btn small', disabled: off || !(layer.adjust || layer.filter),
          onclick: () => store.commit('Reset adjustments', patch(layer.id, { adjust: undefined, filter: undefined })),
        }, 'Reset'),
        el('button', {
          type: 'button', class: 'btn small primary', disabled: off || !changed,
          onclick: () => {
            try {
              store.commit('Terapkan adjustments', patch(layer.id, bakeAdjustments(layer)));
            } catch { toast('Gagal menerapkan: memori perangkat tidak cukup'); }
          },
        }, 'Terapkan')),
      el('p', { class: 'section-title' }, 'Filter'), filters,
      ...(layer.filter ? [slider('Kekuatan filter', layer.filter.amount, 0, 100,
        (amount) => patch(layer.id, { filter: { ...layer.filter, amount } }), 'Kekuatan filter', off)] : []),
      ...ADJUSTMENTS.flatMap(([group, specs]) => [
        el('p', { class: 'section-title' }, group),
        ...specs.filter((s) => canBlur || !spatial.includes(s.id)).map(adjustSlider),
      ]),
      el('p', { class: 'note' }, 'Tidak merusak foto asli: nilai bisa diubah kapan saja sampai Anda menekan Terapkan.'));
  }

  return { render };
}
