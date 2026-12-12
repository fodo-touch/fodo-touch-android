/** Gabung layer: merender beberapa layer menjadi satu layer gambar baru. */
import { boundsOf, corners } from './transform.js';
import { padding } from './shapes.js';
import { drawLayers } from './render.js';
import { effectPadding } from './effects.js';
import {
  createEmptyLayer, createImageLayer, isProtected, locate, replaceWithMerged,
} from './layers.js';

const MAX_AREA = 4096 * 4096;

const drawable = (layers) => layers.flatMap((l) => {
  if (!l.visible || l.type === 'empty') return [];
  return l.children ? drawable(l.children) : [l];
});

/** Kotak pembatas semua konten (termasuk yang di luar canvas, selama muat di memori). */
export function contentBounds(layers) {
  const points = drawable(layers).flatMap((l) => corners(l,
    padding(l) + effectPadding(l) / Math.max(0.01, Math.min(Math.abs(l.scaleX), Math.abs(l.scaleY)))));
  return points.length ? boundsOf(points) : null;
}

function rasterize(doc, layers, name) {
  let box = contentBounds(layers);
  if (!box) return { layer: createEmptyLayer(doc, name), cropped: false };
  let cropped = false;
  if ((box.right - box.left) * (box.bottom - box.top) > MAX_AREA) {
    box = {
      left: Math.max(0, box.left), top: Math.max(0, box.top),
      right: Math.min(doc.width, box.right), bottom: Math.min(doc.height, box.bottom),
    };
    cropped = true;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, box.right - box.left);
  canvas.height = Math.max(1, box.bottom - box.top);
  const ctx = canvas.getContext('2d');
  ctx.translate(-box.left, -box.top);
  drawLayers(ctx, layers);
  const layer = createImageLayer(doc, canvas, name);
  return {
    layer: { ...layer, scaleX: 1, scaleY: 1, x: box.left + canvas.width / 2, y: box.top + canvas.height / 2 },
    cropped,
  };
}

/** Anak tersembunyi di dalam grup yang dilebur: dikeluarkan, bukan dibuang. */
const hiddenChildren = (layers) => layers.flatMap((l) => (l.children || []).filter((c) => !c.visible));

/** Alasan tidak bisa "gabung ke bawah", atau null bila bisa. Untuk grup: gabungkan isinya. */
export function mergeDownBlocker(state) {
  const at = locate(state, state.activeId);
  if (!at) return 'Pilih layer dulu';
  if (isProtected(state, at.layer.id)) return 'Layer terkunci';
  if (!at.layer.visible) return 'Tampilkan layer dulu';
  if (at.layer.type === 'group') return at.layer.children.length ? null : 'Grup kosong';
  const below = at.siblings[at.index - 1];
  if (!below) return 'Tidak ada layer di bawahnya';
  if (below.type === 'group') return 'Layer di bawah adalah grup; gabungkan grupnya dulu';
  if (isProtected(state, below.id)) return 'Layer di bawah terkunci';
  if (!below.visible) return 'Layer di bawah tersembunyi';
  if (below.clip && !at.layer.clip) return 'Layer di bawah memakai clipping; lepas clipping-nya dulu';
  return null;
}

/** Mengembalikan { state, label, warning }. Panggil hanya bila mergeDownBlocker() null. */
export function mergeDown(state) {
  const at = locate(state, state.activeId);
  if (at.layer.type === 'group') {
    const group = at.layer;
    const { layer, cropped } = rasterize(state, group.children, group.name);
    const merged = { ...layer, opacity: group.opacity, blend: group.blend };
    const next = replaceWithMerged(state, [group.id], merged);
    const at2 = next.layers.indexOf(merged);
    next.layers.splice(at2 + 1, 0, ...hiddenChildren([group]));
    return { state: next, label: 'Gabungkan grup', warning: warn(cropped, false) };
  }
  const upper = at.layer;
  const lower = at.siblings[at.index - 1];
  // Blending mode hanya bisa dipertahankan persis bila tidak ada apa pun di bawah pasangan ini.
  const isBottom = at.index === 1 && (!at.parent || state.layers.indexOf(at.parent) === 0);
  const approximate = lower.blend !== 'source-over' || (upper.blend !== 'source-over' && !isBottom);
  // dua-duanya ter-clip ke dasar yang sama: hasilnya tetap ter-clip
  const shared = !!(lower.clip && upper.clip);
  const pair = [{ ...lower, blend: 'source-over', clip: false }, shared ? { ...upper, clip: false } : upper];
  const { layer, cropped } = rasterize(state, pair, lower.name);
  const merged = { ...layer, blend: lower.blend, clip: lower.clip };
  return { state: replaceWithMerged(state, [lower.id, upper.id], merged), label: 'Gabungkan ke bawah', warning: warn(cropped, approximate) };
}

function warn(cropped, approximate) {
  if (cropped) return 'Bagian di luar canvas terpotong karena terlalu besar';
  if (approximate) return 'Tampilan bisa sedikit berubah karena blending mode. Undo bila tidak sesuai.';
  return null;
}

const visibleTop = (state) => state.layers.filter((l) => l.visible);

export function mergeVisibleBlocker(state) {
  const visible = visibleTop(state);
  if (visible.length < 2 && visible[0]?.type !== 'group') return 'Butuh minimal dua layer terlihat';
  if (visible.some((l) => isProtected(state, l.id))) return 'Ada layer terkunci';
  return null;
}

/** Semua yang terlihat menjadi satu layer; layer tersembunyi di tingkat atas tetap ada. */
export function mergeVisible(state) {
  const visible = visibleTop(state);
  const { layer, cropped } = rasterize(state, visible, 'Gabungan');
  const hidden = state.layers.filter((l) => !l.visible);
  // layer gabungan menempati posisi layer terlihat paling bawah
  const below = state.layers.slice(0, state.layers.indexOf(visible[0])).length;
  const layers = [...hidden.slice(0, below), layer, ...hiddenChildren(visible), ...hidden.slice(below)];
  return { state: { ...state, layers, activeId: layer.id }, label: 'Gabungkan semua terlihat', warning: warn(cropped, false) };
}

