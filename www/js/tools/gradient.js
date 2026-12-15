import { paintOnLayer } from '../paint.js';
import { fillBuffer, selectionBounds } from '../selection.js';
import { paintBlocker } from '../operations.js';
import { getActive, updateLayer } from '../layers.js';
import { el } from '../utils.js';
import { choices, drawHandle } from './controls.js';

export const gradient = {
  kind: 'linear',
  end: 'transparent',
  endColor: '#ffffff',
  drag: null,

  down({ store, ui }, e) {
    const reason = paintBlocker(store.state);
    if (reason) { ui.toast(reason); return; }
    this.drag = { from: e.doc, to: e.doc };
  },
  move({ view }, e) {
    if (!this.drag) return;
    this.drag.to = e.doc;
    view.requestRender();
  },
  up({ store, view, getColor }, e) {
    const d = this.drag;
    this.drag = null;
    view.requestRender();
    if (!d || !e.moved) return;
    const doc = store.state;
    const layer = getActive(doc);
    const buffer = fillBuffer(doc, (ctx) => {
      const { from, to } = d;
      const g = this.kind === 'linear'
        ? ctx.createLinearGradient(from.x, from.y, to.x, to.y)
        : ctx.createRadialGradient(from.x, from.y, 0, from.x, from.y, Math.hypot(to.x - from.x, to.y - from.y));
      g.addColorStop(0, getColor());
      g.addColorStop(1, this.end === 'transparent' ? `${getColor()}00` : this.endColor);
      return g;
    });
    const next = paintOnLayer(layer, buffer, selectionBounds(doc));
    if (next !== layer) store.commit('Gradient', updateLayer(doc, layer.id, next));
  },
  cancel({ view }) { this.drag = null; view.requestRender(); },

  overlay({ view }, ctx) {
    if (!this.drag) return;
    const a = view.toScreen(this.drag.from);
    const b = view.toScreen(this.drag.to);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = '#ff6b4a';
    ctx.lineWidth = 2;
    ctx.stroke();
    drawHandle(ctx, a, true);
    drawHandle(ctx, b, true);
  },

  options({ refresh }) {
    return [
      ...choices([['linear', 'Linear'], ['radial', 'Radial']], this.kind, (v) => { this.kind = v; refresh(); }),
      ...choices([['transparent', 'Ke transparan'], ['color', 'Ke warna']], this.end, (v) => { this.end = v; refresh(); }),
      this.end === 'color' && el('input', {
        type: 'color', value: this.endColor, 'aria-label': 'Warna akhir', oninput: (e) => { this.endColor = e.target.value; },
      }),
    ];
  },
};
