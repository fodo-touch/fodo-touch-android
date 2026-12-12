/** Geometri layer: posisi (titik tengah), skala, rotasi, skew. Perspective ada di perspective.js. */
const rad = (deg) => (deg * Math.PI) / 180;

/** Matriks tanpa skala: dipakai handle resize. */
export function frameMatrix(layer) {
  const kx = Math.tan(rad(layer.skewX || 0));
  const ky = Math.tan(rad(layer.skewY || 0));
  return new DOMMatrix()
    .translateSelf(layer.x, layer.y)
    .rotateSelf(layer.rotation)
    .multiplySelf(new DOMMatrix([1, ky, kx, 1, 0, 0]));
}

/** Koordinat lokal (0,0 = tengah layer) -> koordinat dokumen. */
export const layerMatrix = (layer) => frameMatrix(layer).scaleSelf(layer.scaleX, layer.scaleY);

export function applyTransform(ctx, layer) {
  const m = layerMatrix(layer);
  ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
}

export const apply = (matrix, x, y) => {
  const p = matrix.transformPoint({ x, y });
  return { x: p.x, y: p.y };
};

/** Empat pojok (kiri-atas, kanan-atas, kanan-bawah, kiri-bawah). pad = tambahan piksel lokal. */
export function corners(layer, pad = 0) {
  const m = layerMatrix(layer);
  const hw = layer.width / 2 + pad;
  const hh = layer.height / 2 + pad;
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => apply(m, x, y));
}

/** Titik dokumen -> koordinat isi layer (0,0 = pojok kiri-atas), atau null bila di luar. */
export function toLayerPoint(layer, point) {
  const p = apply(layerMatrix(layer).inverse(), point.x, point.y);
  if (Math.abs(p.x) > layer.width / 2 || Math.abs(p.y) > layer.height / 2) return null;
  return { x: p.x + layer.width / 2, y: p.y + layer.height / 2 };
}

export function boundsOf(points) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  // toleransi kecil agar galat pecahan tidak menambah satu piksel
  const left = Math.floor(Math.min(...xs) + 1e-6);
  const top = Math.floor(Math.min(...ys) + 1e-6);
  return { left, top, right: Math.ceil(Math.max(...xs) - 1e-6), bottom: Math.ceil(Math.max(...ys) - 1e-6) };
}
