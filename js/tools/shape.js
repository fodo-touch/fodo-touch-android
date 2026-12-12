import { addLayer, createShapeLayer } from '../layers.js';
import { SHAPES } from '../shapes.js';
import { el } from '../utils.js';
import { choices, slider } from './controls.js';

/** Drag di canvas membuat layer shape baru. */
export const shape = {
  kind: 'rect',
  fill: true,
  outline: false,
  outlineColor: '#ffffff',
  strokeWidth: 8,
  sides: 6,
  start: null,
  before: null,

  down({ store }, e) { this.start = e.doc; this.before = store.state; },
  move({ store, getColor }, e) {
    if (!this.start || !e.moved) return;
    store.preview(addLayer(this.before, this.build(this.start, e.doc, getColor())));
  },
  up({ store }, e) {
    const started = this.start;
    this.start = null;
    if (!started || !e.moved || store.state === this.before) return;
    store.commit('Tambah shape', store.state);
  },
  cancel({ store }) {
    if (this.start) store.revert();
    this.start = null;
  },

  build(a, b, color) {
    const doc = this.before;
    const count = doc.layers.length + 1;
    const props = {
      shape: this.kind, sides: this.sides, strokeWidth: this.strokeWidth,
      fill: this.fill ? color : null,
      stroke: this.outline ? this.outlineColor : null,
    };
    const name = `${SHAPES.find(([v]) => v === this.kind)[1]} ${count}`;
    if (this.kind === 'line') {
      // garis memakai warna aktif; panjang dan sudut mengikuti arah drag
      return createShapeLayer(doc, name, {
        ...props, fill: null, stroke: color,
        x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
        width: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), height: Math.max(1, this.strokeWidth),
        rotation: Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI),
      });
    }
    if (!props.fill && !props.stroke) props.fill = color;
    return createShapeLayer(doc, name, {
      ...props,
      x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
      width: Math.max(1, Math.abs(b.x - a.x)), height: Math.max(1, Math.abs(b.y - a.y)),
    });
  },

  options({ refresh }) {
    const toggle = (key, label) => el('label', { class: 'opt' }, el('input', {
      type: 'checkbox', checked: this[key], onchange: (e) => { this[key] = e.target.checked; refresh(); },
    }), label);
    const line = this.kind === 'line';
    return [
      ...choices(SHAPES, this.kind, (v) => { this.kind = v; refresh(); }),
      !line && toggle('fill', 'Isi'),
      !line && toggle('outline', 'Garis tepi'),
      !line && this.outline && el('input', {
        type: 'color', value: this.outlineColor, 'aria-label': 'Warna garis', oninput: (e) => { this.outlineColor = e.target.value; },
      }),
      (line || this.outline) && slider('Tebal', this.strokeWidth, 1, 100, 'px', (v) => { this.strokeWidth = v; }),
      this.kind === 'polygon' && slider('Sisi', this.sides, 3, 12, '', (v) => { this.sides = v; }),
    ];
  },
};
