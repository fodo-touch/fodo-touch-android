/** Kontrol kecil untuk bilah opsi alat. */
import { el } from '../utils.js';

export function slider(label, value, min, max, unit, oninput) {
  const out = el('output', {}, `${value}${unit}`);
  return el('label', { class: 'opt' }, label, el('input', {
    type: 'range', min: String(min), max: String(max), value: String(value), 'aria-label': label,
    oninput: (e) => { const v = Number(e.target.value); out.textContent = `${v}${unit}`; oninput(v); },
  }), out);
}

export const chip = (label, onclick, props = {}) => el('button', { type: 'button', class: 'chip', onclick, ...props }, label);

export const choices = (list, current, pick) =>
  list.map(([value, label]) => chip(label, () => pick(value), { 'aria-pressed': String(value === current) }));

/** Handle persegi di koordinat layar. */
export function drawHandle(ctx, p, round = false) {
  ctx.beginPath();
  if (round) ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
  else ctx.rect(p.x - 5, p.y - 5, 10, 10);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#35B9FF';
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
}

/** Radius sentuh handle dalam piksel layar. */
export const HIT = 18;
export const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= HIT;
