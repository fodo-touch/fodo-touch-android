import { cropDocument } from '../operations.js';
import { selectionBounds } from '../selection.js';
import { el, clamp } from '../utils.js';
import { chip, drawHandle, near } from './controls.js';

const RATIOS = [['0', 'Bebas'], ['1', '1:1'], ['0.8', '4:5'], ['1.7778', '16:9'], ['0.5625', '9:16']];
const HANDLES = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];

/** Persegi terbesar dengan rasio tertentu di tengah kotak. */
function fitRatio({ x, y, w, h }, ratio) {
  if (!ratio) return { x, y, w, h };
  const nw = Math.min(w, h * ratio);
  const nh = nw / ratio;
  return { x: x + (w - nw) / 2, y: y + (h - nh) / 2, w: nw, h: nh };
}

export const crop = {
  rect: null,
  ratio: 0,
  drag: null,

  /** Dipanggil saat alat dipilih dan setiap dokumen berubah. */
  activate({ store, view }) {
    const doc = store.state;
    if (!doc) return;
    const b = selectionBounds(doc);
    this.rect = fitRatio({ x: b.left, y: b.top, w: b.right - b.left, h: b.bottom - b.top }, this.ratio);
    view.requestRender();
  },

  points(view) {
    const r = this.rect;
    return HANDLES.map(([u, v]) => view.toScreen({ x: r.x + r.w * u, y: r.y + r.h * v }));
  },

  down({ view }, e) {
    const index = this.points(view).findIndex((p) => near(e.screen, p));
    const r = this.rect;
    const inside = e.doc.x >= r.x && e.doc.x <= r.x + r.w && e.doc.y >= r.y && e.doc.y <= r.y + r.h;
    if (index >= 0) this.drag = { handle: HANDLES[index], from: { ...r }, start: e.doc };
    else if (inside) this.drag = { handle: null, from: { ...r }, start: e.doc };
  },

  move({ store, view }, e) {
    const d = this.drag;
    if (!d) return;
    const doc = store.state;
    const dx = e.doc.x - d.start.x;
    const dy = e.doc.y - d.start.y;
    const { x, y, w, h } = d.from;
    if (!d.handle) {
      this.rect = { w, h, x: clamp(x + dx, 0, doc.width - w), y: clamp(y + dy, 0, doc.height - h) };
    } else {
      const [u, v] = d.handle;
      let left = x, top = y, right = x + w, bottom = y + h;
      if (u === 0) left = clamp(left + dx, 0, right - 1);
      if (u === 1) right = clamp(right + dx, left + 1, doc.width);
      if (v === 0) top = clamp(top + dy, 0, bottom - 1);
      if (v === 1) bottom = clamp(bottom + dy, top + 1, doc.height);
      if (this.ratio) {
        let nw = right - left;
        let nh = bottom - top;
        if (u === 0.5) nw = nh * this.ratio; else nh = nw / this.ratio;
        // jangkar di sisi seberang handle, tidak melewati tepi dokumen
        const maxW = u === 0 ? x + w : doc.width - x;
        const maxH = v === 0 ? y + h : doc.height - y;
        const k = Math.min(1, maxW / nw, maxH / nh);
        nw *= k;
        nh *= k;
        left = u === 0 ? x + w - nw : x;
        top = v === 0 ? y + h - nh : y;
        right = left + nw;
        bottom = top + nh;
      }
      this.rect = { x: left, y: top, w: right - left, h: bottom - top };
    }
    view.requestRender();
  },
  up() { this.drag = null; },
  cancel({ view }) {
    if (this.drag) this.rect = this.drag.from;
    this.drag = null;
    view.requestRender();
  },

  commit({ store, ui }) {
    const doc = store.state;
    const x = clamp(Math.round(this.rect.x), 0, doc.width - 1);
    const y = clamp(Math.round(this.rect.y), 0, doc.height - 1);
    const w = clamp(Math.round(this.rect.w), 1, doc.width - x);
    const h = clamp(Math.round(this.rect.h), 1, doc.height - y);
    if (w === doc.width && h === doc.height) { ui.toast('Geser tepi kotak untuk menentukan area crop'); return; }
    store.commit('Crop', cropDocument(doc, { x, y, w, h }));
  },

  overlay({ view }, ctx) {
    if (!this.rect) return;
    const p = this.points(view);
    const [a, c] = [p[0], p[4]];
    const w = c.x - a.x;
    const h = c.y - a.y;
    ctx.beginPath();
    ctx.rect(0, 0, view.canvas.clientWidth, view.canvas.clientHeight);
    ctx.rect(a.x, a.y, w, h);
    ctx.fillStyle = '#000000a6';
    ctx.fill('evenodd');
    ctx.beginPath();
    for (const t of [1 / 3, 2 / 3]) {
      ctx.moveTo(a.x + w * t, a.y); ctx.lineTo(a.x + w * t, c.y);
      ctx.moveTo(a.x, a.y + h * t); ctx.lineTo(c.x, a.y + h * t);
    }
    ctx.strokeStyle = '#ffffff66';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(a.x, a.y, w, h);
    p.forEach((point) => drawHandle(ctx, point));
  },

  options(context) {
    const pick = el('select', {
      'aria-label': 'Rasio crop',
      onchange: (e) => { this.ratio = Number(e.target.value); this.activate(context); },
    }, ...RATIOS.map(([v, label]) => el('option', { value: v }, label)));
    pick.value = RATIOS.find(([v]) => Number(v) === this.ratio)?.[0] ?? '0';
    return [pick,
      chip('Terapkan', () => this.commit(context), { class: 'chip primary' }),
      chip('Reset', () => this.activate(context))];
  },
};
