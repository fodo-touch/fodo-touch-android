/** Lasso bebas (seret) dan poligon (ketuk titik demi titik). */
import { commitSelection, selectionMode, selectionOptions } from './selection-common.js';
import { chip, choices, drawHandle, near } from './controls.js';

function polygon(points, doc) {
  const clamped = points.map((p) => ({
    x: Math.min(doc.width, Math.max(0, p.x)), y: Math.min(doc.height, Math.max(0, p.y)),
  }));
  const xs = clamped.map((p) => p.x);
  const ys = clamped.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { type: 'polygon', points: clamped, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, inverted: false };
}

export const lasso = {
  kind: 'free',
  points: [],
  drawing: false,

  down(_, e) {
    if (this.kind === 'free') {
      this.points = [e.doc];
      this.drawing = true;
    }
  },
  move({ view }, e) {
    if (!this.drawing) return;
    const last = this.points.at(-1);
    if (Math.hypot(e.doc.x - last.x, e.doc.y - last.y) * view.zoom < 3) return;
    this.points.push(e.doc);
    view.requestRender();
  },
  up(context, e) {
    const { store, view, refresh } = context;
    if (this.kind === 'free') {
      if (!this.drawing) return;
      this.drawing = false;
      if (this.points.length > 2) this.finishShape(context);
      else {
        this.points = [];
        if (!e.moved && selectionMode.value === 'new' && store.state.selection) {
          store.commit('Batal seleksi', { ...store.state, selection: null });
        }
        view.requestRender();
      }
    } else if (!e.moved) {
      if (this.points.length > 2 && near(e.screen, view.toScreen(this.points[0]))) this.finishShape(context);
      else this.points.push(e.doc);
      refresh();
    }
  },
  finishShape({ store, view, ui, refresh }) {
    const shape = polygon(this.points, store.state);
    this.points = [];
    if (shape.w >= 1 && shape.h >= 1) commitSelection(store, ui, shape, 'Seleksi lasso');
    view.requestRender();
    refresh();
  },
  commit(context) { if (this.points.length > 2) this.finishShape(context); },
  cancel({ view }) {
    // cubit-zoom tidak boleh membuang titik poligon yang sudah dibuat
    if (this.drawing) this.points = [];
    this.drawing = false;
    view.requestRender();
  },
  deactivate() { this.points = []; this.drawing = false; },

  overlay({ view }, ctx) {
    if (!this.points.length) return;
    ctx.beginPath();
    this.points.forEach((p, i) => {
      const s = view.toScreen(p);
      ctx[i ? 'lineTo' : 'moveTo'](s.x, s.y);
    });
    ctx.strokeStyle = '#ff6b4a';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (this.kind === 'poly') this.points.forEach((p, i) => drawHandle(ctx, view.toScreen(p), i === 0));
  },

  options(context) {
    const { refresh, view } = context;
    return [
      ...choices([['free', 'Bebas'], ['poly', 'Poligon']], this.kind, (v) => { this.kind = v; this.points = []; refresh(); }),
      this.points.length > 2 && chip('Tutup bentuk', () => this.finishShape(context), { class: 'chip primary' }),
      this.points.length > 0 && chip('Hapus titik', () => { this.points.pop(); refresh(); view.requestRender(); }),
      ...selectionOptions(context),
    ];
  },
};
