/** Operasi seluruh dokumen: ubah ukuran gambar/kanvas, putar, balik. */
import { cropDocument } from './operations.js';
import { mapEffects } from './effects.js';

const mapLeaves = (layers, fn) => layers.map((l) => (l.children ? { ...l, children: mapLeaves(l.children, fn) } : fn(l)));

const transform = (state, width, height, fn) =>
  ({ ...state, width, height, selection: null, layers: mapLeaves(state.layers, fn) });

/** Skala proporsional seluruh isi. */
export function resizeImage(state, width) {
  const k = width / state.width;
  return transform(state, width, Math.max(1, Math.round(state.height * k)), (l) => ({
    ...l, x: l.x * k, y: l.y * k, scaleX: l.scaleX * k, scaleY: l.scaleY * k, effects: mapEffects(l.effects, k),
  }));
}

/** Mengubah luas kanvas dari tengah tanpa menskalakan isi. Layer latar penuh ikut menyesuaikan. */
export function resizeCanvas(state, width, height) {
  const covers = (l) => l.type === 'fill' && !l.rotation && l.scaleX === 1 && l.scaleY === 1
    && l.width === state.width && l.height === state.height && l.x === state.width / 2 && l.y === state.height / 2;
  const grown = { ...state, layers: mapLeaves(state.layers, (l) => (covers(l) ? { ...l, width, height } : l)) };
  return cropDocument(grown, { x: Math.round((state.width - width) / 2), y: Math.round((state.height - height) / 2), w: width, h: height });
}

/** direction: 1 = searah jarum jam, -1 = berlawanan. */
export function rotateDocument(state, direction) {
  const { width, height } = state;
  return transform(state, height, width, (l) => ({
    ...l,
    x: direction > 0 ? height - l.y : l.y,
    y: direction > 0 ? l.x : width - l.x,
    rotation: (l.rotation + direction * 90) % 360,
    effects: mapEffects(l.effects, 1, (a) => a + direction * 90),
  }));
}

export function flipDocument(state, axis) {
  const horizontal = axis === 'x';
  return transform(state, state.width, state.height, (l) => ({
    ...l,
    ...(horizontal ? { x: state.width - l.x, scaleX: -l.scaleX } : { y: state.height - l.y, scaleY: -l.scaleY }),
    rotation: -l.rotation, skewX: -(l.skewX || 0), skewY: -(l.skewY || 0),
    effects: mapEffects(l.effects, 1, (a) => (horizontal ? 180 - a : -a)),
  }));
}
