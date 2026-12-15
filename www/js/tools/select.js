import { commitSelection, selectionMode, selectionOptions } from './selection-common.js';
import { choices } from './controls.js';

const rectFrom = (a, b, doc) => {
  const clampX = (v) => Math.round(Math.min(doc.width, Math.max(0, v)));
  const clampY = (v) => Math.round(Math.min(doc.height, Math.max(0, v)));
  const x = clampX(Math.min(a.x, b.x));
  const y = clampY(Math.min(a.y, b.y));
  return { x, y, w: clampX(Math.max(a.x, b.x)) - x, h: clampY(Math.max(a.y, b.y)) - y };
};

export const select = {
  shape: 'rect',
  start: null,
  draft: null,

  down(_, e) { this.start = e.doc; this.draft = null; },
  move({ store, view }, e) {
    if (!this.start || !e.moved) return;
    this.draft = { type: this.shape, inverted: false, ...rectFrom(this.start, e.doc, store.state) };
    // mode Baru: seleksi langsung diperlihatkan; mode lain: bentuk baru digambar di atas yang lama
    if (selectionMode.value === 'new') store.preview({ ...store.state, selection: this.draft });
    else view.requestRender();
  },
  up({ store, view, ui, refresh }, e) {
    if (!this.start) return;
    const { draft } = this;
    this.start = this.draft = null;
    if (!e.moved) {
      if (selectionMode.value === 'new' && store.state.selection) store.commit('Batal seleksi', { ...store.state, selection: null });
    } else if (draft && draft.w > 0 && draft.h > 0) commitSelection(store, ui, draft, 'Seleksi');
    else store.revert();
    view.requestRender();
    refresh();
  },
  cancel({ store, view }) {
    if (this.start) store.revert();
    this.start = this.draft = null;
    view.requestRender();
  },

  overlay({ view }, ctx) {
    const d = this.draft;
    if (!d || selectionMode.value === 'new') return;
    const a = view.toScreen(d);
    const w = d.w * view.zoom;
    const h = d.h * view.zoom;
    ctx.beginPath();
    if (d.type === 'ellipse') ctx.ellipse(a.x + w / 2, a.y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else ctx.rect(a.x, a.y, w, h);
    ctx.strokeStyle = '#ff6b4a';
    ctx.lineWidth = 2;
    ctx.stroke();
  },

  options(context) {
    return [
      ...choices([['rect', 'Kotak'], ['ellipse', 'Elips']], this.shape, (v) => { this.shape = v; context.refresh(); }),
      ...selectionOptions(context),
    ];
  },
};
