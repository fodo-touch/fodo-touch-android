/**
 * Hapus Latar (klasik): kunci warna dari warna latar, hasilnya masuk ke layer mask (non-destruktif).
 * Pratinjau digambar sebagai lapisan warna di atas bagian yang akan disembunyikan.
 */
import { getActive, isLocked, updateLayer } from '../layers.js';
import { apply, layerMatrix, toLayerPoint } from '../transform.js';
import { newCanvas, pixels } from '../paint.js';
import { estimateBackground, hideMap } from '../bgremove.js';
import { maskFromHide } from '../mask.js';
import { chip, slider } from './controls.js';
import { el } from '../utils.js';

const MAX_SIDE = 2048;

export const bgremove = {
  color: null, // null = otomatis dari tepi gambar
  tolerance: 40,
  soft: 24,
  shrink: 0,
  smooth: 1,
  edgeOnly: true,
  pending: null, // {layer, mw, mh, hide, tint, color}
  frame: 0,

  usable(state) {
    const layer = state && getActive(state);
    return layer && layer.type === 'image' && layer.visible ? layer : null;
  },

  /** Dipanggil setiap dokumen berubah: buang pratinjau yang sudah tidak sesuai. */
  activate({ store }) {
    const p = this.pending;
    if (p && getActive(store.state) !== p.layer) this.pending = null;
  },

  deactivate() { this.pending = null; },
  cancel() { this.pending = null; },

  /** Hitung ulang peta sembunyi untuk layer aktif. */
  compute(context) {
    const { store, ui } = context;
    const layer = this.usable(store.state);
    if (!layer) { ui.toast('Pilih satu layer Gambar yang terlihat'); return; }
    if (isLocked(store.state, layer.id)) { ui.toast('Layer terkunci'); return; }
    let p = this.pending;
    try {
      if (!p || p.layer !== layer) {
        const scale = Math.max(1, Math.max(layer.width, layer.height) / MAX_SIDE);
        const mw = Math.max(1, Math.ceil(layer.width / scale));
        const mh = Math.max(1, Math.ceil(layer.height / scale));
        const work = newCanvas(mw, mh);
        const ctx = work.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(pixels(layer), 0, 0, mw, mh);
        p = this.pending = { layer, mw, mh, src: ctx.getImageData(0, 0, mw, mh), tint: newCanvas(mw, mh) };
      }
      const color = this.color || estimateBackground(p.src);
      p.color = color;
      p.hide = hideMap(p.src, { color, tolerance: this.tolerance, soft: this.soft, edgeOnly: this.edgeOnly, shrink: this.shrink, smooth: this.smooth });
      const tctx = p.tint.getContext('2d');
      const img = tctx.createImageData(p.mw, p.mh);
      let hidden = 0;
      for (let i = 0; i < p.hide.length; i++) {
        const o = i * 4;
        img.data[o] = 166; img.data[o + 1] = 77; img.data[o + 2] = 255;
        img.data[o + 3] = Math.round(p.hide[i] * 0.6);
        if (p.hide[i] > 127) hidden++;
      }
      tctx.putImageData(img, 0, 0);
      p.percent = Math.round((hidden / p.hide.length) * 100);
    } catch {
      this.pending = null;
      ui.toast('Gagal memproses: memori perangkat tidak cukup');
    }
  },

  up(context, e) {
    if (e.moved) return;
    const layer = this.usable(context.store.state);
    if (!layer) { context.ui.toast('Pilih satu layer Gambar yang terlihat'); return; }
    const at = toLayerPoint(layer, e.doc);
    if (!at) { context.ui.toast('Ketuk di dalam layer untuk memilih warna latar'); return; }
    const probe = newCanvas(3, 3);
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    pctx.drawImage(pixels(layer), Math.floor(at.x) - 1, Math.floor(at.y) - 1, 3, 3, 0, 0, 3, 3);
    const src = pctx.getImageData(0, 0, 3, 3).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < 9; i++) for (let c = 0; c < 3; c++) sum[c] += src[i * 4 + c];
    this.color = sum.map((v) => Math.round(v / 9));
    this.recompute(context, true);
  },

  /** full = bilah opsi digambar ulang (jangan saat slider sedang digeser). */
  recompute(context, full = false) {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const had = !!this.pending?.hide;
      this.compute(context);
      if (full || !had || !this.pending?.hide) context.refresh();
      else {
        if (this.percentEl) this.percentEl.textContent = `${this.pending.percent}% disembunyikan`;
        context.view.requestRender();
      }
    });
  },

  apply(context) {
    const { store, ui } = context;
    const p = this.pending;
    if (!p || !p.hide) { ui.toast('Ketuk "Otomatis" atau ketuk warna latar dulu'); return; }
    const layer = getActive(store.state);
    if (layer !== p.layer) { this.pending = null; return; }
    const mask = maskFromHide(layer, p.hide, p.mw, p.mh);
    this.pending = null;
    store.commit('Hapus latar', updateLayer(store.state, layer.id, { mask }));
    ui.toast('Latar disembunyikan lewat mask. Bisa dirapikan dengan Kuas/Penghapus mode mask.');
  },

  overlay({ view }, ctx) {
    const p = this.pending;
    if (!p?.tint) return;
    const layer = p.layer;
    const m = layerMatrix(layer);
    const to = (x, y) => { const d = apply(m, x, y); return view.toScreen(d); };
    const o = to(0, 0);
    const ex = to(1, 0);
    const ey = to(0, 1);
    ctx.save();
    ctx.transform(ex.x - o.x, ex.y - o.y, ey.x - o.x, ey.y - o.y, o.x, o.y);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(p.tint, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
    ctx.restore();
  },

  options(context) {
    const p = this.pending;
    const swatch = this.color || p?.color;
    return [
      chip('Otomatis', () => { this.color = null; this.recompute(context, true); }, { 'aria-pressed': String(!this.color), 'data-bg': 'auto' }),
      swatch && el('span', { class: 'hint', 'data-bg': 'color', style: `border-left: 14px solid rgb(${swatch.join(',')}); padding-left: 6px` }, this.color ? 'Warna dipilih' : 'Warna latar'),
      el('span', { class: 'hint' }, 'ketuk latar untuk memilih warna'),
      slider('Toleransi', this.tolerance, 0, 200, '', (v) => { this.tolerance = v; this.recompute(context); }),
      slider('Lembut', this.soft, 1, 100, '', (v) => { this.soft = v; this.recompute(context); }),
      slider('Kikis', this.shrink, 0, 8, 'px', (v) => { this.shrink = v; this.recompute(context); }),
      slider('Haluskan', this.smooth, 0, 8, 'px', (v) => { this.smooth = v; this.recompute(context); }),
      chip('Dari tepi', () => { this.edgeOnly = !this.edgeOnly; this.recompute(context, true); },
        { 'aria-pressed': String(this.edgeOnly), title: 'Aktif: hanya latar yang tersambung ke tepi. Mati: semua warna serupa di seluruh gambar.' }),
      p?.hide && (this.percentEl = el('span', { class: 'hint', 'data-bg': 'percent' }, `${p.percent}% disembunyikan`)),
      chip('Terapkan', () => this.apply(context), { class: 'chip primary', 'data-bg': 'apply' }),
      chip('Batal', () => { this.pending = null; context.refresh(); }, { 'data-bg': 'cancel' }),
    ];
  },
};
