/** Efek layer (bayangan, pendar, garis tepi, lapisan warna). Ukuran dalam piksel dokumen. */

export const EFFECTS = [
  ['shadow', 'Bayangan', { color: '#000000', opacity: 60, size: 12, distance: 14, angle: 45 },
    [['size', 'Kelembutan', 0, 100], ['distance', 'Jarak', 0, 150], ['angle', 'Sudut', -180, 180], ['opacity', 'Opacity', 0, 100]]],
  ['glow', 'Pendar', { color: '#ffd54a', opacity: 90, size: 16 },
    [['size', 'Ukuran', 1, 100], ['opacity', 'Opacity', 0, 100]]],
  ['outline', 'Garis tepi', { color: '#ffffff', size: 6 }, [['size', 'Tebal', 1, 60]]],
  ['overlay', 'Lapisan warna', { color: '#ff6b4a', opacity: 100 }, [['opacity', 'Opacity', 0, 100]]],
];

export const hasEffects = (layer) => !!layer.effects && Object.values(layer.effects).some(Boolean);

/** Seberapa jauh efek keluar dari isi layer (piksel dokumen). */
export function effectPadding(layer) {
  const { shadow, glow, outline } = layer.effects || {};
  return Math.ceil((outline?.size || 0)
    + Math.max(shadow ? shadow.distance + shadow.size * 1.5 : 0, glow ? glow.size * 2 : 0));
}

/** Mengubah panjang (px dokumen) saat dokumen diubah ukurannya, dan sudut saat diputar/dibalik. */
export function mapEffects(effects, scale = 1, angle = (a) => a) {
  if (!effects) return effects;
  const next = {};
  for (const [key, value] of Object.entries(effects)) {
    if (!value) continue;
    next[key] = { ...value };
    if (value.size !== undefined) next[key].size = Math.round(value.size * scale);
    if (value.distance !== undefined) next[key].distance = Math.round(value.distance * scale);
    if (value.angle !== undefined) next[key].angle = ((((angle(value.angle) + 180) % 360) + 360) % 360) - 180;
  }
  return next;
}
