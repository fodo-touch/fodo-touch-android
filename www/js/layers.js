/**
 * Model dokumen. Semua fungsi murni: menerima state, mengembalikan state baru.
 * Objek layer tidak pernah diubah di tempat; bitmap dipakai bersama antar snapshot.
 * layers[0] = paling bawah. Grup = { type: 'group', children: [...] }, satu tingkat saja.
 */
import { uid } from './utils.js';

export const BLEND_MODES = [
  ['source-over', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'],
  ['darken', 'Darken'], ['lighten', 'Lighten'], ['soft-light', 'Soft Light'],
  ['hard-light', 'Hard Light'], ['difference', 'Difference'], ['exclusion', 'Exclusion'],
  ['color-dodge', 'Color Dodge'], ['color-burn', 'Color Burn'], ['lighter', 'Add'],
  ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Color'], ['luminosity', 'Luminosity'],
];

export const LAYER_TYPES = { image: 'Gambar', fill: 'Warna', empty: 'Kosong', text: 'Teks', shape: 'Shape', group: 'Grup' };

const common = (type, name) => ({
  id: uid(), type, name, visible: true, locked: false, opacity: 1, blend: 'source-over',
});

const base = (type, name, doc, width, height) => ({
  ...common(type, name),
  x: doc.width / 2, y: doc.height / 2, width, height, scaleX: 1, scaleY: 1, rotation: 0, skewX: 0, skewY: 0,
});

/** Gambar yang lebih besar dari dokumen diskalakan agar pas (piksel asli tidak diubah). */
export function createImageLayer(doc, bitmap, name) {
  const layer = base('image', name, doc, bitmap.width, bitmap.height);
  const fit = Math.min(1, doc.width / bitmap.width, doc.height / bitmap.height);
  return { ...layer, bitmap, scaleX: fit, scaleY: fit };
}

/** Layer gambar dengan kotak tertentu (koordinat dokumen); dipakai impor PSD. */
export const createImageLayerAt = (name, bitmap, { left, top }, props = {}) => ({
  ...common('image', name), x: left + bitmap.width / 2, y: top + bitmap.height / 2,
  width: bitmap.width, height: bitmap.height, scaleX: 1, scaleY: 1, rotation: 0, skewX: 0, skewY: 0, bitmap, ...props,
});

export const createGroup = (name, children, props = {}) => ({ ...common('group', name), collapsed: false, children, ...props });

export const createFillLayer = (doc, color, name = 'Latar') =>
  ({ ...base('fill', name, doc, doc.width, doc.height), color });

export const createEmptyLayer = (doc, name) => base('empty', name, doc, doc.width, doc.height);

/** Ukuran width/height dihitung oleh fitText() di shapes.js. */
export const createTextLayer = (doc, text, point, color) => ({
  ...base('text', text.split('\n')[0].slice(0, 30), doc, 1, 1), x: point.x, y: point.y,
  text, color, font: 'sans-serif', size: Math.max(12, Math.round(Math.min(doc.width, doc.height) / 12)),
  bold: false, italic: false, align: 'center', letterSpacing: 0,
});

export const createShapeLayer = (doc, name, props) => ({ ...base('shape', name, doc, 1, 1), ...props });

export const createDocument = (width, height) => ({ width, height, layers: [], activeId: null, selection: null });

/** Semua entri (grup beserta anaknya), urut bawah ke atas. */
export const allLayers = (layers) => layers.flatMap((l) => (l.children ? [l, ...allLayers(l.children)] : [l]));

/** Posisi sebuah entri: { layer, parent (grup atau null), siblings, index }. */
export function locate(state, id) {
  for (const [index, layer] of state.layers.entries()) {
    if (layer.id === id) return { layer, parent: null, siblings: state.layers, index };
    const child = layer.children?.findIndex((c) => c.id === id) ?? -1;
    if (child >= 0) return { layer: layer.children[child], parent: layer, siblings: layer.children, index: child };
  }
  return null;
}

export const getLayer = (state, id) => locate(state, id)?.layer || null;
export const getActive = (state) => getLayer(state, state.activeId);

/** Terkunci sendiri atau karena grupnya. */
export function isLocked(state, id) {
  const at = locate(state, id);
  return !!at && (at.layer.locked || !!at.parent?.locked);
}

/** Tidak boleh dihapus/digabung/digeser: terkunci, atau grup yang berisi layer terkunci. */
export const isProtected = (state, id) =>
  isLocked(state, id) || !!getLayer(state, id)?.children?.some((c) => c.locked);

/** Mengganti daftar saudara (tingkat atas atau isi satu grup). */
const withSiblings = (state, parent, siblings) => ({
  ...state,
  layers: parent ? state.layers.map((l) => (l === parent ? { ...l, children: siblings } : l)) : siblings,
});

const insert = (list, index, ...items) => [...list.slice(0, index), ...items, ...list.slice(index)];

/** Menyisipkan di atas entri aktif; bila yang aktif grup terbuka, masuk ke dalamnya. */
export function addLayer(state, layer) {
  const at = locate(state, state.activeId);
  let next;
  if (!at) next = withSiblings(state, null, [...state.layers, layer]);
  else if (at.layer.type === 'group' && layer.type !== 'group') {
    next = withSiblings(state, at.layer, [...at.layer.children, layer]);
  } else next = withSiblings(state, at.parent, insert(at.siblings, at.index + 1, layer));
  return { ...next, activeId: layer.id };
}

export function updateLayer(state, id, patch) {
  const at = locate(state, id);
  if (!at) return state;
  return withSiblings(state, at.parent, at.siblings.map((l) => (l === at.layer ? { ...l, ...patch } : l)));
}

export function removeLayer(state, id) {
  const at = locate(state, id);
  if (!at) return state;
  const siblings = at.siblings.filter((l) => l !== at.layer);
  const neighbour = siblings[Math.max(0, at.index - 1)] || at.parent;
  return { ...withSiblings(state, at.parent, siblings), activeId: neighbour?.id ?? null };
}

const clone = (layer) => ({
  ...layer, id: uid(), ...(layer.children && { children: layer.children.map(clone) }),
});

export function duplicateLayer(state, id) {
  const at = locate(state, id);
  if (!at) return state;
  const copy = { ...clone(at.layer), name: `${at.layer.name} salinan`, locked: false };
  return { ...withSiblings(state, at.parent, insert(at.siblings, at.index + 1, copy)), activeId: copy.id };
}

/**
 * direction: +1 naik, -1 turun. Layer masuk ke grup terbuka yang dilewatinya
 * dan keluar dari grup saat sudah di ujung.
 */
export function reorderLayer(state, id, direction) {
  const at = locate(state, id);
  if (!at) return state;
  const { layer, parent, siblings, index } = at;
  const other = siblings[index + direction];
  const rest = siblings.filter((l) => l !== layer);

  if (other?.type === 'group' && layer.type !== 'group' && !other.collapsed && !other.locked) {
    const children = direction > 0 ? [layer, ...other.children] : [...other.children, layer];
    return withSiblings(state, null, rest.map((l) => (l === other ? { ...other, children } : l)));
  }
  if (other) {
    const next = [...siblings];
    [next[index], next[index + direction]] = [other, layer];
    return withSiblings(state, parent, next);
  }
  if (!parent || parent.locked) return state;
  const group = { ...parent, children: rest };
  const groupAt = state.layers.indexOf(parent);
  const top = state.layers.map((l) => (l === parent ? group : l));
  return { ...state, layers: insert(top, direction > 0 ? groupAt + 1 : groupAt, layer) };
}

export function canReorder(state, id, direction) {
  return reorderLayer(state, id, direction) !== state;
}

/** Membungkus layer aktif ke dalam grup baru. Hanya untuk layer di tingkat atas. */
export function groupLayer(state, id, name) {
  const at = locate(state, id);
  if (!at || at.parent || at.layer.type === 'group') return state;
  const group = { ...common('group', name), collapsed: false, children: [at.layer] };
  return { ...state, layers: state.layers.map((l) => (l === at.layer ? group : l)), activeId: group.id };
}

export function ungroup(state, id) {
  const at = locate(state, id);
  if (at?.layer.type !== 'group') return state;
  const { children } = at.layer;
  const layers = [...state.layers.slice(0, at.index), ...children, ...state.layers.slice(at.index + 1)];
  const next = children.at(-1) || layers[Math.max(0, at.index - 1)];
  return { ...state, layers, activeId: next?.id ?? null };
}

/** Mengganti beberapa saudara berurutan dengan satu layer hasil gabungan. */
export function replaceWithMerged(state, ids, merged) {
  const at = locate(state, ids[0]);
  const siblings = at.siblings.filter((l) => !ids.includes(l.id));
  siblings.splice(at.index, 0, merged);
  return { ...withSiblings(state, at.parent, siblings), activeId: merged.id };
}
