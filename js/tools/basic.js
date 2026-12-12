import { el } from '../utils.js';

export const hand = {
  move({ view }, e) { view.panBy(e.dx, e.dy); },
};

export const zoom = {
  out: false,
  up({ view }, e) {
    if (e.moved) return;
    view.zoomAt(e.alt || this.out ? 1 / 1.6 : 1.6, e.screen.x, e.screen.y);
  },
  options({ refresh }) {
    const choice = (label, out) => el('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(this.out === out),
      onclick: () => { this.out = out; refresh(); },
    }, label);
    return [choice('Perbesar', false), choice('Perkecil', true)];
  },
};

export const eyedropper = {
  down(ctx, e) { this.pick(ctx, e); },
  move(ctx, e) { this.pick(ctx, e); },
  pick({ view, setColor }, e) {
    const color = view.pickColor(e.doc);
    if (color) setColor(color);
  },
  options({ getColor }) {
    return [el('i', { style: `background:${getColor()}` }), getColor().toUpperCase()];
  },
};
