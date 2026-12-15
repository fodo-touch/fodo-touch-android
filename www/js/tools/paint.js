/** Brush, Eraser, Clone Stamp, Healing. Goresan dikumpulkan di buffer, ditempel ke layer saat dilepas. */
import { newCanvas, paintOnLayer } from '../paint.js';
import { selectionMask } from '../selection.js';
import { maskEditing, paintMask } from '../mask.js';
import { sampleDocument } from '../sample.js';
import { isAdjusted } from '../process.js';
import { healBuffer, MAX_HEAL_SIDE } from '../heal.js';
import { paintBlocker } from '../operations.js';
import { getActive, updateLayer } from '../layers.js';
import { chip, slider } from './controls.js';
import { clamp, el } from '../utils.js';

/** Satu cap kuas bulat; hardness 100 = tepi tegas. */
function makeDab(size, hardness, color) {
  const dab = newCanvas(size, size);
  const ctx = dab.getContext('2d');
  const r = size / 2;
  if (hardness >= 100) ctx.fillStyle = color;
  else {
    const g = ctx.createRadialGradient(r, r, r * (hardness / 100), r, r, r);
    g.addColorStop(0, color);
    g.addColorStop(1, `${color}00`);
    ctx.fillStyle = g;
  }
  ctx.beginPath();
  ctx.arc(r, r, r, 0, Math.PI * 2);
  ctx.fill();
  return dab;
}

/** kind: 'paint' (kuas/penghapus), 'clone', atau 'heal'. */
function brushLike({ kind = 'paint', mode = 'source-over', label, hardness }) {
  return {
    size: 40,
    hardness,
    opacity: 100,
    stroke: null,
    pointer: null,
    // clone & healing
    sampleAll: false,
    aligned: true,
    source: null,
    offset: null,
    picking: false,
    doc: null,

    down(context, e) {
      const { store, view, ui, getColor, refresh } = context;
      const doc = store.state;
      if (kind === 'clone' && (this.picking || e.alt)) {
        this.source = e.doc;
        this.offset = null;
        this.picking = false;
        ui.toast('Sumber diatur. Sekarang sapukan di area tujuan.');
        refresh();
        return;
      }
      if (kind === 'clone' && !this.source) { ui.toast('Ketuk "Atur sumber", lalu ketuk area yang ingin disalin'); return; }
      const editingMask = maskEditing(doc);
      if (kind !== 'paint' && editingMask) { ui.toast('Selesaikan edit mask dulu'); return; }
      const reason = paintBlocker(doc, editingMask);
      if (reason) { ui.toast(reason); return; }

      let snapshot = null;
      if (kind !== 'paint') {
        // layer kosong tidak punya piksel sendiri: ambil dari semua layer
        const target = getActive(doc);
        const adjusted = isAdjusted(target);
        if (adjusted && this.sampleAll) ui.toast('Layer ini disesuaikan: sumber diambil dari layer ini saja');
        snapshot = sampleDocument(doc, !adjusted && (this.sampleAll || target.type === 'empty'), true);
      }
      if (kind === 'clone' && (!this.aligned || !this.offset)) {
        this.offset = { x: this.source.x - e.doc.x, y: this.source.y - e.doc.y };
      }

      if (kind === 'paint' && mode === 'source-over' && !editingMask && isAdjusted(getActive(doc))) {
        ui.toast('Layer ini disesuaikan: warna goresan ikut disesuaikan');
      }
      const raw = newCanvas(doc.width, doc.height);
      // dengan seleksi: goresan mentah disaring ke buffer kedua, hanya pada area yang berubah
      const buffer = doc.selection ? newCanvas(doc.width, doc.height) : raw;
      const color = kind === 'heal' ? '#ff4a4a' : mode === 'destination-out' || editingMask ? '#000000' : getColor();
      const size = Math.max(1, Math.round(this.size));
      this.stroke = {
        id: doc.activeId, raw, buffer, ctx: raw.getContext('2d'), snapshot, last: e.doc, region: null, editingMask,
        selection: doc.selection && selectionMask(doc),
        dab: makeDab(size, this.hardness, color),
        patch: kind === 'clone' ? newCanvas(size, size) : null,
      };
      this.stamp(e.doc, e.pressure);
      this.pointer = e.screen;
      const opacity = kind === 'heal' ? 0.45 : this.opacity / 100;
      view.setLive(editingMask
        ? { id: doc.activeId, maskStroke: buffer, reveal: mode === 'source-over', opacity }
        : { id: doc.activeId, buffer, mode: kind === 'paint' ? mode : 'source-over', opacity });
    },

    stamp(point, pressure = 1) {
      const s = this.stroke;
      const size = s.dab.width * pressure;
      const r = size / 2;
      let { dab } = s;
      if (kind === 'clone') {
        const c = s.patch.getContext('2d');
        c.globalCompositeOperation = 'source-over';
        c.clearRect(0, 0, s.patch.width, s.patch.height);
        const k = s.patch.width / size;
        c.setTransform(k, 0, 0, k, -(point.x - r + this.offset.x) * k, -(point.y - r + this.offset.y) * k);
        c.drawImage(s.snapshot, 0, 0);
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalCompositeOperation = 'destination-in';
        c.drawImage(s.dab, 0, 0);
        dab = s.patch;
      }
      s.ctx.drawImage(dab, point.x - r, point.y - r, size, size);
      if (s.selection) this.filterSelection(point.x - r - 1, point.y - r - 1, size + 2);
      const g = s.region || { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
      s.region = {
        left: Math.min(g.left, point.x - r), top: Math.min(g.top, point.y - r),
        right: Math.max(g.right, point.x + r), bottom: Math.max(g.bottom, point.y + r),
      };
    },

    filterSelection(x, y, size) {
      const s = this.stroke;
      const left = Math.floor(x);
      const top = Math.floor(y);
      const side = Math.ceil(size) + 1;
      const ctx = s.buffer.getContext('2d');
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, side, side);
      ctx.clip();
      ctx.clearRect(left, top, side, side);
      ctx.drawImage(s.raw, 0, 0);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(s.selection, 0, 0);
      ctx.restore();
    },

    move({ view }, e) {
      this.pointer = e.screen;
      const s = this.stroke;
      if (!s) return;
      const distance = Math.hypot(e.doc.x - s.last.x, e.doc.y - s.last.y);
      const spacing = Math.max(1, s.dab.width * 0.1);
      if (distance < spacing) return;
      const steps = Math.floor(distance / spacing);
      for (let i = 1; i <= steps; i++) {
        this.stamp({
          x: s.last.x + ((e.doc.x - s.last.x) * i * spacing) / distance,
          y: s.last.y + ((e.doc.y - s.last.y) * i * spacing) / distance,
        }, e.pressure);
      }
      s.last = {
        x: s.last.x + ((e.doc.x - s.last.x) * steps * spacing) / distance,
        y: s.last.y + ((e.doc.y - s.last.y) * steps * spacing) / distance,
      };
      view.refresh();
    },

    up({ store, view, ui }) {
      const s = this.stroke;
      this.stroke = null;
      this.pointer = null;
      view.setLive(null);
      if (!s) return;
      const doc = store.state;
      const layer = getActive(doc);
      const region = {
        left: Math.max(0, Math.floor(s.region.left)), top: Math.max(0, Math.floor(s.region.top)),
        right: Math.min(doc.width, Math.ceil(s.region.right)), bottom: Math.min(doc.height, Math.ceil(s.region.bottom)),
      };
      if (layer?.id !== s.id || region.right <= region.left || region.bottom <= region.top) return;
      const opacity = this.opacity / 100;
      if (s.editingMask) {
        const reveal = mode === 'source-over';
        store.commit(reveal ? 'Mask: tampilkan' : 'Mask: sembunyikan',
          updateLayer(doc, layer.id, paintMask(layer, s.buffer, region, { reveal, opacity })));
        return;
      }
      let buffer = s.buffer;
      if (kind === 'heal') {
        if (Math.max(region.right - region.left, region.bottom - region.top) > MAX_HEAL_SIDE) {
          ui.toast('Area terlalu besar untuk Healing. Sapukan bagian yang lebih kecil.');
          return;
        }
        buffer = healBuffer(s.snapshot, s.buffer, region);
        if (!buffer) { ui.toast('Tidak menemukan area sumber yang cocok di sekitarnya'); return; }
      }
      const next = paintOnLayer(layer, buffer, region, { mode: kind === 'paint' ? mode : 'source-over', opacity });
      if (next !== layer) store.commit(label, updateLayer(doc, layer.id, next));
    },

    cancel({ view }) {
      this.stroke = null;
      this.pointer = null;
      view.setLive(null);
    },

    activate({ store }) {
      // sumber clone tidak berlaku untuk dokumen lain
      const key = `${store.state.width}x${store.state.height}:${store.name}`;
      if (this.doc !== key) { this.doc = key; this.source = this.offset = null; }
    },
    deactivate() { this.picking = false; },

    /** Lingkaran ukuran kuas selama menggores, dan penanda sumber clone. */
    overlay({ view }, ctx) {
      const ring = (p, radius) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 0.5;
        ctx.stroke();
      };
      if (this.pointer) ring(this.pointer, (this.size / 2) * view.zoom);
      if (kind !== 'clone' || !this.source) return;
      let point = this.source;
      if (this.stroke) point = { x: this.stroke.last.x + this.offset.x, y: this.stroke.last.y + this.offset.y };
      const p = view.toScreen(point);
      ring(p, Math.max(8, (this.size / 2) * view.zoom));
      ctx.beginPath();
      ctx.moveTo(p.x - 12, p.y);
      ctx.lineTo(p.x + 12, p.y);
      ctx.moveTo(p.x, p.y - 12);
      ctx.lineTo(p.x, p.y + 12);
      ctx.strokeStyle = '#ff6b4a';
      ctx.lineWidth = 2;
      ctx.stroke();
    },

    options({ store, refresh }) {
      const toggle = (text, key) => chip(text, () => { this[key] = !this[key]; if (key === 'aligned') this.offset = null; refresh(); },
        { 'aria-pressed': String(this[key]) });
      const masking = kind === 'paint' && maskEditing(store.state);
      return [
        masking && chip(`Edit mask: ${mode === 'source-over' ? 'menampilkan' : 'menyembunyikan'} · Selesai`,
          () => store.amend({ maskTarget: null }), { class: 'chip primary' }),
        kind === 'clone' && toggle('Atur sumber', 'picking'),
        kind === 'heal' && el('span', { class: 'opt' }, 'Sapu sedikit lebih besar dari noda'),
        kind === 'clone' && toggle('Selaras', 'aligned'),
        kind !== 'paint' && toggle('Semua layer', 'sampleAll'),
        slider('Ukuran', this.size, 1, 400, 'px', (v) => { this.size = v; }),
        slider('Keras', this.hardness, 0, 100, '%', (v) => { this.hardness = v; }),
        kind !== 'heal' && slider('Opacity', this.opacity, 1, 100, '%', (v) => { this.opacity = v; }),
      ];
    },

    resize(factor, { refresh }) {
      this.size = clamp(Math.round(this.size * factor), 1, 400);
      refresh();
    },
  };
}

export const brush = brushLike({ label: 'Goresan kuas', hardness: 80 });
export const eraser = brushLike({ mode: 'destination-out', label: 'Hapus', hardness: 100 });
export const clone = brushLike({ kind: 'clone', label: 'Clone Stamp', hardness: 60 });
export const heal = brushLike({ kind: 'heal', label: 'Healing', hardness: 100 });
