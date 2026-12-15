/** Mode sementara: geser empat pojok, lalu Terapkan. Dibuka dari tab Properti. */
import { getLayer, updateLayer } from '../layers.js';
import { corners } from '../transform.js';
import { isConvex, warpImage } from '../perspective.js';
import { pixels } from '../paint.js';
import { chip, drawHandle, near } from './controls.js';

export const perspective = {
  id: 'perspective',
  cursor: 'crosshair',
  layerId: null,
  quad: null,
  index: -1,

  start(context, layerId) {
    this.layerId = layerId;
    this.quad = corners(getLayer(context.store.state, layerId));
    this.index = -1;
    context.view.setLive({ id: layerId, quad: this.quad });
  },

  down({ view }, e) { this.index = this.quad.findIndex((p) => near(e.screen, view.toScreen(p))); },
  move({ view }, e) {
    if (this.index < 0) return;
    const next = this.quad.map((p, i) => (i === this.index ? e.doc : p));
    if (!isConvex(next)) return;
    this.quad = next;
    view.setLive({ id: this.layerId, quad: next });
  },
  up() { this.index = -1; },
  cancel() { this.index = -1; },

  commit(context) {
    const { store, ui } = context;
    const layer = getLayer(store.state, this.layerId);
    const result = warpImage(pixels(layer), this.quad);
    if (!result) { ui.toast('Hasil perspective terlalu besar'); return; }
    const { canvas, left, top } = result;
    context.finish();
    store.commit('Perspective', updateLayer(store.state, layer.id, {
      bitmap: canvas, strokes: [], ox: 0, oy: 0, width: canvas.width, height: canvas.height,
      x: left + canvas.width / 2, y: top + canvas.height / 2,
      scaleX: 1, scaleY: 1, rotation: 0, skewX: 0, skewY: 0,
    }));
  },

  deactivate({ view }) { view.setLive(null); this.layerId = null; },

  overlay({ view }, ctx) {
    if (!this.layerId) return;
    const p = this.quad.map((q) => view.toScreen(q));
    ctx.beginPath();
    p.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](q.x, q.y));
    ctx.closePath();
    ctx.strokeStyle = '#ff6b4a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    p.forEach((q) => drawHandle(ctx, q, true));
  },

  options(context) {
    return ['Geser pojok', chip('Terapkan', () => this.commit(context), { class: 'chip primary' }), chip('Batal', () => context.finish())];
  },
};
