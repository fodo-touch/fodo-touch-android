/** Layer teks dan shape: tetap vektor (bisa diedit) sampai dirasterisasi. */
import { newCanvas } from './paint.js';
import { tracePath } from './pathgeo.js';

export const FONTS = [['sans-serif', 'Sans'], ['serif', 'Serif'], ['monospace', 'Monospace'], ['cursive', 'Cursive']];
export const SHAPES = [['rect', 'Kotak'], ['ellipse', 'Elips'], ['line', 'Garis'], ['polygon', 'Poligon']];

const LINE_HEIGHT = 1.2;
const GENERIC = new Set(['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'system-ui']);
/** Nama font pengguna bisa berisi spasi/angka: harus diberi tanda kutip agar valid di CSS. */
export const familyCss = (name) => (GENERIC.has(name) ? name : `"${String(name).replace(/["\\]/g, '')}", sans-serif`);
const fontOf = (l) => `${l.italic ? 'italic ' : ''}${l.bold ? '700 ' : '400 '}${l.size}px ${familyCss(l.font)}`;

function setText(ctx, layer) {
  ctx.font = fontOf(layer);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${layer.letterSpacing}px`;
}

let ruler;
/** Menghitung ulang lebar/tinggi layer teks setelah isinya berubah. */
export function fitText(layer) {
  ruler ??= newCanvas(1, 1).getContext('2d');
  setText(ruler, layer);
  const lines = layer.text.split('\n');
  const width = Math.ceil(Math.max(1, ...lines.map((line) => ruler.measureText(line).width)));
  return { ...layer, width, height: Math.ceil(lines.length * layer.size * LINE_HEIGHT) };
}

/** Digambar dengan titik (0,0) di tengah layer. */
export function drawVector(ctx, layer) {
  const { width: w, height: h } = layer;
  if (layer.type === 'text') {
    setText(ctx, layer);
    ctx.fillStyle = layer.color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = layer.align;
    const x = { left: -w / 2, center: 0, right: w / 2 }[layer.align];
    layer.text.split('\n').forEach((line, i) => ctx.fillText(line, x, -h / 2 + (i + 0.5) * layer.size * LINE_HEIGHT));
    return;
  }
  ctx.beginPath();
  if (layer.shape === 'rect') ctx.rect(-w / 2, -h / 2, w, h);
  else if (layer.shape === 'ellipse') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (layer.shape === 'path') {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    tracePath(ctx, layer.path.points, layer.path.closed);
  } else if (layer.shape === 'line') { ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); }
  else {
    for (let i = 0; i < layer.sides; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / layer.sides;
      ctx[i ? 'lineTo' : 'moveTo']((Math.cos(a) * w) / 2, (Math.sin(a) * h) / 2);
    }
    ctx.closePath();
  }
  if (layer.fill && layer.shape !== 'line') { ctx.fillStyle = layer.fill; ctx.fill(); }
  if (layer.stroke && layer.strokeWidth > 0) {
    ctx.strokeStyle = layer.stroke;
    ctx.lineWidth = layer.strokeWidth;
    ctx.stroke();
  }
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
}

/** Ruang ekstra (piksel lokal) yang dipakai gambar di luar kotak layer. */
export function padding(layer) {
  if (layer.type === 'text') return Math.ceil(layer.size * 0.3);
  if (layer.type === 'shape' && layer.stroke) return Math.ceil(layer.strokeWidth * (layer.shape === 'polygon' ? 1.5 : 0.5));
  return 0;
}
