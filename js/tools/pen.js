/**
 * Pen: path Bézier yang nyaman untuk layar sentuh.
 *  - ketuk = titik sudut; ketuk lalu seret = titik halus dengan handle
 *  - ketuk titik awal = tutup path; ketuk garis = sisipkan titik; seret titik/handle = ubah bentuk
 *  - titik dan handle punya area sentuh besar; semua aksi lain ada di bilah opsi
 * Hasil menjadi layer Shape (tetap bisa diedit: pilih layernya lalu "Edit path").
 */
import { addLayer, createShapeLayer, getActive, getLayer, isLocked, removeLayer, updateLayer } from '../layers.js';
import { nearestOnPath, pathBounds, setSmooth, splitSegment, tracePath } from '../pathgeo.js';
import { layerMatrix, apply } from '../transform.js';
import { newCanvas } from '../paint.js';
import { selectionFromMask } from '../selection.js';
import { chip, slider } from './controls.js';
import { commitSelection } from './selection-common.js';
import { el } from '../utils.js';

const REACH = 24; // radius sentuh (px layar), lebih besar dari alat lain karena jari menutupi titik
const ACCENT = '#35B9FF';
const blank = (x, y) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0, smooth: false });
const len = (x, y) => Math.hypot(x, y);

export const pen = {
  points: [],
  closed: false,
  sel: -1,
  layerId: null, // layer Shape milik path ini (dibuat otomatis saat titik ke-2, atau layer lama yang sedang diedit)
  live: false,   // true = layer dibuat sesi ini (gaya Isi/Garis diatur dari bilah opsi)
  entry: false,  // true = langkah Undo dokumen untuk path ini sudah dibuka (perubahan berikutnya menyatu)
  styleTimer: 0,
  key: '',
  drag: null,
  // riwayat path yang sedang dibuat: tiap langkah = satu titik (atau satu perubahan bentuk)
  past: [],
  future: [],
  last: '{"points":[],"closed":false,"sel":-1}',
  fill: false,
  outline: true,
  outlineColor: '#ffffff',
  strokeWidth: 8,

  activate(context) {
    const { store } = context;
    this.ctx = context;
    if (!this.colorBound) { this.colorBound = true; document.getElementById('color')?.addEventListener('input', () => this.onColor()); }
    // path yang belum selesai milik dokumen sebelumnya tidak dibawa ke dokumen baru
    const key = `${store.state.width}x${store.state.height}:${store.name}`;
    if (this.key !== key) { this.key = key; this.reset(); }
    // layer path dihapus dari luar (Undo dokumen, panel layer): lepaskan path ini
    if (this.layerId && !getLayer(store.state, this.layerId)) this.reset();
  },
  /** Keluar dari Pen: path sudah ada sebagai layer, jadi cukup dilepas dari alat. */
  deactivate() { this.flushStyle(); this.reset(); this.ctx = null; },
  /** Mengganti warna utama saat path masih "hidup": layer path ikut berganti warna. */
  onColor() {
    const context = this.ctx;
    if (!context || !this.live || !this.layerId) return;
    const { store, getColor } = context;
    const layer = getLayer(store.state, this.layerId);
    if (!layer || isLocked(store.state, layer.id)) return;
    const color = getColor();
    store.preview(updateLayer(store.state, layer.id, { fill: layer.fill ? color : null, stroke: layer.stroke ? (layer.fill ? layer.stroke : color) : null }));
    this.pendingStyle = () => store.amend({});
    clearTimeout(this.styleTimer);
    this.styleTimer = setTimeout(() => this.flushStyle(), 350);
  },
  reset() {
    clearTimeout(this.styleTimer);
    this.points = []; this.closed = false; this.sel = -1; this.layerId = null; this.live = false; this.entry = false; this.drag = null;
    this.clearHistory();
  },
  flushStyle() { if (this.pendingStyle) { const fn = this.pendingStyle; this.pendingStyle = null; clearTimeout(this.styleTimer); fn(); } },

  /* ---------- Undo/redo khusus path (Ctrl+Z / tombol Undo saat Pen aktif) ---------- */
  snapshot() { return JSON.stringify({ points: this.points, closed: this.closed, sel: this.sel }); },
  clearHistory() { this.past = []; this.future = []; this.last = this.snapshot(); },
  /** Catat satu langkah bila bentuk path berubah sejak langkah terakhir. */
  settle() {
    const now = this.snapshot();
    // memilih titik saja (tanpa mengubah bentuk) bukan langkah riwayat
    const shape = (j) => { const o = JSON.parse(j); return JSON.stringify([o.points, o.closed]); };
    if (shape(now) === shape(this.last)) { this.last = now; return; }
    this.past.push(this.last);
    if (this.past.length > 200) this.past.shift();
    this.future = [];
    this.last = now;
  },
  restore(json) {
    const s = JSON.parse(json);
    this.points = s.points; this.closed = s.closed; this.sel = Math.min(s.sel, s.points.length - 1);
    this.last = json;
  },
  canHistory(kind) { return kind === 'undo' ? this.past.length > 0 : this.future.length > 0; },
  /** Mengembalikan true bila langkah ditangani di sini (bukan riwayat dokumen). */
  history(kind, context) {
    if (this.drag) return true; // sedang menyeret: abaikan
    this.settle();
    if (!this.canHistory(kind)) return false;
    if (kind === 'undo') { this.future.push(this.last); this.restore(this.past.pop()); }
    else { this.past.push(this.last); this.restore(this.future.pop()); }
    this.sync(context);
    context.refresh();
    return true;
  },

  screen(view, p, handle) {
    return view.toScreen(handle ? { x: p.x + p[handle === 'in' ? 'ix' : 'ox'], y: p.y + p[handle === 'in' ? 'iy' : 'oy'] } : p);
  },

  hit(view, pos) {
    const at = (p, handle) => Math.hypot(this.screen(view, p, handle).x - pos.x, this.screen(view, p, handle).y - pos.y);
    const p = this.points[this.sel];
    if (p) {
      for (const handle of ['out', 'in']) {
        const dx = p[handle === 'in' ? 'ix' : 'ox'];
        const dy = p[handle === 'in' ? 'iy' : 'oy'];
        if (len(dx, dy) * view.zoom > 6 && at(p, handle) <= REACH) return { kind: handle, index: this.sel };
      }
    }
    let best = -1;
    let bestD = REACH;
    this.points.forEach((q, i) => { const d = at(q); if (d <= bestD) { best = i; bestD = d; } });
    return best >= 0 ? { kind: 'anchor', index: best } : null;
  },

  down({ view, store }, e) {
    const hit = this.hit(view, e.screen);
    this.drag = null;
    if (hit) {
      const p = this.points[hit.index];
      this.drag = { ...hit, start: e.doc, orig: { ...p }, previous: this.sel };
      this.sel = hit.index;
      return;
    }
    const near = this.points.length > 1
      ? nearestOnPath(this.points, this.closed, (p) => view.toScreen(p), e.screen) : null;
    if (near && near.d <= REACH * 0.7) { this.drag = { kind: 'segment', near }; return; }
    if (this.closed) { this.sel = -1; this.drag = { kind: 'none' }; return; }
    const doc = store.state;
    const p = blank(Math.min(doc.width, Math.max(0, e.doc.x)), Math.min(doc.height, Math.max(0, e.doc.y)));
    this.points = [...this.points, p];
    this.sel = this.points.length - 1;
    this.drag = { kind: 'new', index: this.sel, start: e.doc };
  },

  move({ view }, e) {
    const d = this.drag;
    if (!d || !e.moved) return;
    const p = this.points[d.index];
    const dx = e.doc.x - (d.start?.x ?? 0);
    const dy = e.doc.y - (d.start?.y ?? 0);
    if (d.kind === 'new') {
      Object.assign(p, { ox: dx, oy: dy, ix: -dx, iy: -dy, smooth: true });
    } else if (d.kind === 'anchor') {
      Object.assign(p, { x: d.orig.x + dx, y: d.orig.y + dy });
    } else if (d.kind === 'in' || d.kind === 'out') {
      const mine = d.kind === 'in' ? ['ix', 'iy'] : ['ox', 'oy'];
      const other = d.kind === 'in' ? ['ox', 'oy'] : ['ix', 'iy'];
      p[mine[0]] = d.orig[mine[0]] + dx;
      p[mine[1]] = d.orig[mine[1]] + dy;
      const size = len(p[mine[0]], p[mine[1]]);
      if (p.smooth && size > 0.001) {
        // sisi lain berlawanan arah, panjangnya dipertahankan
        const keep = len(d.orig[other[0]], d.orig[other[1]]) || size;
        p[other[0]] = (-p[mine[0]] / size) * keep;
        p[other[1]] = (-p[mine[1]] / size) * keep;
      }
    } else return;
    view.requestRender();
  },

  up(context, e) {
    const { view, refresh, ui } = context;
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (!e.moved) {
      if (d.kind === 'anchor' && d.index === 0 && d.previous !== 0 && !this.closed && this.points.length >= 3) {
        this.closed = true;
        ui.toast('Path ditutup');
      } else if (d.kind === 'segment') {
        this.points = splitSegment(this.points, d.near.index, d.near.t);
        this.sel = d.near.index + 1;
      }
    }
    this.settle();
    this.sync(context);
    refresh();
    view.requestRender();
  },

  cancel({ view }) {
    // cubit-zoom: titik yang baru terpasang oleh jari pertama dibatalkan
    const d = this.drag;
    this.drag = null;
    if (d?.kind === 'new') { this.points = this.points.slice(0, -1); this.sel = this.points.length - 1; }
    else if (d?.orig) Object.assign(this.points[d.index], d.orig);
    view.requestRender();
  },

  /* ---------- Gambar ---------- */
  overlay({ view, getColor }, ctx) {
    if (!this.points.length) return;
    const z = view.zoom;
    const map = this.points.map((p) => {
      const a = view.toScreen(p);
      return { ...a, ix: p.ix * z, iy: p.iy * z, ox: p.ox * z, oy: p.oy * z, smooth: p.smooth };
    });
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const trace = () => { ctx.beginPath(); tracePath(ctx, map, this.closed); };
    if (!this.layerId) {
      const stroke = this.fill ? this.outlineColor : getColor();
      if (this.fill) { trace(); ctx.globalAlpha = 0.45; ctx.fillStyle = getColor(); ctx.fill(); }
      if (this.outline || !this.fill) {
        trace(); ctx.globalAlpha = 0.8; ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(1, this.strokeWidth * z); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    trace(); ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5; ctx.stroke();

    const p = map[this.sel];
    if (p) {
      ctx.lineWidth = 1.5;
      for (const [dx, dy] of [[p.ix, p.iy], [p.ox, p.oy]]) {
        if (Math.hypot(dx, dy) < 2) continue;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + dx, p.y + dy); ctx.strokeStyle = ACCENT; ctx.stroke();
        ctx.beginPath(); ctx.arc(p.x + dx, p.y + dy, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
      }
    }
    const closable = !this.closed && map.length >= 3;
    map.forEach((q, i) => {
      const r = 9;
      ctx.beginPath();
      if (q.smooth) ctx.arc(q.x, q.y, r, 0, Math.PI * 2); else ctx.rect(q.x - r, q.y - r, r * 2, r * 2);
      ctx.fillStyle = i === this.sel ? ACCENT : '#fff';
      ctx.fill(); ctx.strokeStyle = ACCENT; ctx.lineWidth = 2; ctx.stroke();
      if (closable && i === 0) { ctx.beginPath(); ctx.arc(q.x, q.y, REACH * 0.7, 0, Math.PI * 2); ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]); }
    });
    ctx.restore();
  },

  /* ---------- Layer otomatis ---------- */
  geometry() {
    const b = pathBounds(this.points, this.closed);
    const cx = (b.left + b.right) / 2;
    const cy = (b.top + b.bottom) / 2;
    return {
      shape: 'path',
      path: { closed: this.closed, points: this.points.map((p) => ({ ...p, x: p.x - cx, y: p.y - cy })) },
      x: cx, y: cy, width: Math.max(1, Math.ceil(b.right - b.left)), height: Math.max(1, Math.ceil(b.bottom - b.top)),
      scaleX: 1, scaleY: 1, rotation: 0, skewX: 0, skewY: 0,
    };
  },
  style(existing, getColor) {
    const color = getColor();
    return {
      fill: this.fill ? (existing?.fill ?? color) : null,
      stroke: this.outline || !this.fill ? (existing?.stroke ?? (this.fill ? this.outlineColor : color)) : null,
      strokeWidth: this.strokeWidth,
    };
  },
  /**
   * Menyamakan layer Shape dengan titik-titik path. Layer dibuat otomatis saat titik ke-2 (satu langkah Undo
   * "Path"); perubahan berikutnya menyatu ke langkah itu, jadi path selalu terlihat di panel layer.
   */
  sync({ store, getColor }, restyle = false) {
    const doc = store.state;
    const n = this.points.length;
    let existing = this.layerId && getLayer(doc, this.layerId);
    if (this.layerId && !existing) { this.layerId = null; this.live = false; this.entry = false; existing = null; }
    if (n < 2) {
      // kurang dari 2 titik bukan path: layer buatan sesi ini ikut hilang
      if (existing && this.live) {
        const next = removeLayer(doc, existing.id);
        this.layerId = null; this.live = false; this.entry = false; // sebelum amend: activate() memeriksa layerId
        store.amend({ layers: next.layers, activeId: next.activeId });
      }
      return;
    }
    const geo = this.geometry();
    if (existing) {
      if (isLocked(doc, existing.id)) return;
      let patch;
      if (this.live) patch = restyle ? { ...geo, ...this.style(existing, getColor) } : geo;
      else {
        const scale = (Math.abs(existing.scaleX) + Math.abs(existing.scaleY)) / 2;
        patch = { ...geo, strokeWidth: (existing.strokeWidth || 1) * scale };
      }
      const next = updateLayer(doc, existing.id, patch);
      if (!this.entry) { store.commit('Edit path', next); this.entry = true; }
      else store.amend({ layers: next.layers });
    } else {
      const layer = createShapeLayer(doc, `Path ${doc.layers.length + 1}`, { ...geo, sides: 6, ...this.style(null, getColor) });
      store.commit('Path', addLayer(doc, layer));
      this.layerId = layer.id; this.live = true; this.entry = true;
    }
  },

  /* ---------- Aksi ---------- */
  /** Selesai: layer sudah ada, cukup lepaskan path dari alat (layer tetap aktif dan bisa diedit lagi). */
  commit(context) {
    const { ui, refresh } = context;
    if (this.points.length < 2) { ui.toast('Tambahkan minimal 2 titik'); return; }
    this.flushStyle();
    this.sync(context);
    this.reset();
    refresh();
    ui.toast('Path tersimpan sebagai layer. Pilih layernya lalu "Edit path" untuk mengubah.');
  },

  /** Membuang path: layer buatan sesi ini dihapus (bisa di-Undo). */
  discard({ store, refresh, view }) {
    const layer = this.live && this.layerId && getLayer(store.state, this.layerId);
    const state = layer ? removeLayer(store.state, layer.id) : null;
    this.reset();
    if (state) store.commit('Buang path', state);
    refresh(); view.requestRender();
  },

  load({ store, ui, refresh }) {
    const layer = getActive(store.state);
    if (layer?.shape !== 'path') return;
    const m = layerMatrix(layer);
    const world = (x, y) => apply(m, x, y);
    this.points = layer.path.points.map((p) => {
      const a = world(p.x, p.y);
      const o = world(p.x + p.ox, p.y + p.oy);
      const i = world(p.x + p.ix, p.y + p.iy);
      return { x: a.x, y: a.y, ox: o.x - a.x, oy: o.y - a.y, ix: i.x - a.x, iy: i.y - a.y, smooth: p.smooth };
    });
    this.closed = layer.path.closed;
    this.layerId = layer.id;
    this.live = false;
    this.entry = false;
    this.sel = -1;
    this.clearHistory();
    ui.toast('Mengedit path. Perubahan langsung tersimpan di layer; gaya warna diatur di tab Properti.');
    refresh();
  },

  toSelection({ store, ui, refresh }) {
    if (this.points.length < 3) { ui.toast('Butuh minimal 3 titik untuk seleksi'); return; }
    const doc = store.state;
    const canvas = newCanvas(doc.width, doc.height);
    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    tracePath(ctx, this.points, true);
    ctx.fill();
    const next = selectionFromMask(canvas);
    if (!next) { ui.toast('Path berada di luar gambar'); return; }
    commitSelection(store, ui, next, 'Seleksi dari path');
    refresh();
  },

  options(context) {
    const { refresh, view, ui, store } = context;
    const n = this.points.length;
    const selected = this.points[this.sel];
    const toggle = (label, key) => el('label', { class: 'opt' }, el('input', {
      type: 'checkbox', checked: this[key], onchange: (e) => { this[key] = e.target.checked; this.sync(context, true); refresh(); },
    }), label);
    const width = (v) => {
      this.strokeWidth = v;
      const layer = this.live && this.layerId && getLayer(store.state, this.layerId);
      if (!layer) return;
      // pratinjau langsung; disatukan ke langkah Undo path setelah jeda (agar slider tidak dibangun ulang saat digeser)
      store.preview(updateLayer(store.state, layer.id, { strokeWidth: v }));
      this.pendingStyle = () => { this.sync(context, true); };
      clearTimeout(this.styleTimer);
      this.styleTimer = setTimeout(() => this.flushStyle(), 350);
    };
    const active = getActive(store.state);
    if (!n) {
      return [
        el('span', { class: 'hint' }, 'Ketuk = titik · seret = kurva. Path langsung jadi layer.'),
        active?.shape === 'path' && chip('Edit path aktif', () => this.load(context), { class: 'chip primary' }),
        toggle('Isi', 'fill'), toggle('Garis', 'outline'),
        (this.outline || !this.fill) && slider('Tebal', this.strokeWidth, 1, 100, 'px', (v) => { this.strokeWidth = v; }),
      ];
    }
    const edit = () => { this.settle(); this.sync(context); refresh(); };
    const remove = () => {
      const i = this.sel >= 0 ? this.sel : n - 1;
      this.points = this.points.filter((_, k) => k !== i);
      if (this.points.length < 3) this.closed = false;
      this.sel = Math.min(i, this.points.length - 1);
      edit();
    };
    const smoothen = () => {
      const next = setSmooth(this.points, this.sel, this.closed, !selected.smooth);
      if (!next) { ui.toast('Tambahkan titik lain dulu'); return; }
      this.points = this.points.map((p, i) => (i === this.sel ? next : p));
      edit();
    };
    const styled = !this.layerId || this.live;
    return [
      chip('Selesai', () => this.commit(context), { class: 'chip primary' }),
      chip('Hapus titik', remove),
      selected && chip(selected.smooth ? 'Jadikan sudut' : 'Jadikan halus', smoothen),
      n >= 3 && chip(this.closed ? 'Buka path' : 'Tutup path', () => { this.closed = !this.closed; edit(); }),
      n >= 3 && chip('Jadi seleksi', () => this.toSelection(context)),
      styled && toggle('Isi', 'fill'),
      styled && toggle('Garis', 'outline'),
      styled && (this.outline || !this.fill) && slider('Tebal', this.strokeWidth, 1, 100, 'px', width),
      this.live
        ? chip('Hapus path', () => this.discard(context))
        : chip(this.layerId ? 'Keluar edit' : 'Buang titik', () => { this.reset(); refresh(); view.requestRender(); }),
    ];
  },
};
