/**
 * Ekspor SVG. Shape, path, teks, warna rata, dan gambar tetap berupa elemen SVG.
 * Layer dengan mask, efek, penyesuaian warna, atau clipping dirasterisasi menjadi <image> PNG
 * (tampilannya tetap sama, tetapi tidak bisa diedit sebagai vektor).
 */
import { layerMatrix } from './transform.js';
import { pixels, newCanvas } from './paint.js';
import { drawLayers } from './render.js';
import { isAdjusted } from './process.js';
import { hasEffects } from './effects.js';
import { segments } from './pathgeo.js';

const BLEND = { 'source-over': 'normal', lighter: 'plus-lighter' };
const blendName = (b) => BLEND[b] || b;
const n = (v) => String(Math.round(v * 1e4) / 1e4);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LINE_HEIGHT = 1.2;

/** Kanvas bisa berupa OffscreenCanvas (tanpa toDataURL): salin ke kanvas biasa bila perlu. */
function dataUrl(source) {
  if (typeof source.toDataURL === 'function') return source.toDataURL('image/png');
  const c = Object.assign(document.createElement('canvas'), { width: source.width, height: source.height });
  c.getContext('2d').drawImage(source, 0, 0);
  const url = c.toDataURL('image/png');
  c.width = c.height = 0;
  return url;
}

const hasMask = (l) => !!l.mask && l.mask.enabled !== false;
const needsRaster = (l) => hasMask(l) || hasEffects(l) || isAdjusted(l);

/** Atribut opacity + blend untuk elemen pembungkus. */
function look(layer) {
  const style = [];
  if (layer.opacity < 1) style.push(`opacity:${n(layer.opacity)}`);
  if (layer.blend !== 'source-over') style.push(`mix-blend-mode:${blendName(layer.blend)}`);
  return style.length ? ` style="${style.join(';')}"` : '';
}

function matrixAttr(layer) {
  const m = layerMatrix(layer);
  return `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map(n).join(' ')})`;
}

function pathData(points, closed) {
  if (!points.length) return '';
  let d = `M${n(points[0].x)} ${n(points[0].y)}`;
  for (const [a, b] of segments(points, closed)) {
    d += `C${n(a.x + a.ox)} ${n(a.y + a.oy)} ${n(b.x + b.ix)} ${n(b.y + b.iy)} ${n(b.x)} ${n(b.y)}`;
  }
  return closed && points.length > 2 ? `${d}Z` : d;
}

function vector(layer) {
  const { width: w, height: h } = layer;
  if (layer.type === 'text') {
    const anchor = { left: 'start', center: 'middle', right: 'end' }[layer.align];
    const x = { left: -w / 2, center: 0, right: w / 2 }[layer.align];
    const font = `font-family="${esc(layer.font)}" font-size="${n(layer.size)}"${layer.bold ? ' font-weight="700"' : ''}${layer.italic ? ' font-style="italic"' : ''}${layer.letterSpacing ? ` letter-spacing="${n(layer.letterSpacing)}"` : ''}`;
    return layer.text.split('\n').map((line, i) =>
      `<text x="${n(x)}" y="${n(-h / 2 + (i + 0.5) * layer.size * LINE_HEIGHT)}" ${font} fill="${esc(layer.color)}" text-anchor="${anchor}" dominant-baseline="central" xml:space="preserve">${esc(line)}</text>`).join('');
  }
  const filled = layer.fill && layer.shape !== 'line';
  const stroked = layer.stroke && layer.strokeWidth > 0;
  const paint = ` fill="${filled ? esc(layer.fill) : 'none'}"${stroked ? ` stroke="${esc(layer.stroke)}" stroke-width="${n(layer.strokeWidth)}" stroke-miterlimit="10"${layer.shape === 'path' ? ' stroke-linejoin="round" stroke-linecap="round"' : ''}` : ''}`;
  if (layer.shape === 'rect') return `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}"${paint}/>`;
  if (layer.shape === 'ellipse') return `<ellipse cx="0" cy="0" rx="${n(w / 2)}" ry="${n(h / 2)}"${paint}/>`;
  if (layer.shape === 'line') return `<line x1="${n(-w / 2)}" y1="0" x2="${n(w / 2)}" y2="0"${paint}/>`;
  if (layer.shape === 'path') return `<path d="${pathData(layer.path.points, layer.path.closed)}"${paint}/>`;
  const pts = [];
  for (let i = 0; i < layer.sides; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / layer.sides;
    pts.push(`${n((Math.cos(a) * w) / 2)},${n((Math.sin(a) * h) / 2)}`);
  }
  return `<polygon points="${pts.join(' ')}"${paint}/>`;
}

export function leafInner(layer) {
  if (layer.type === 'image') {
    const url = dataUrl(pixels(layer));
    return `<image x="${n(-layer.width / 2)}" y="${n(-layer.height / 2)}" width="${n(layer.width)}" height="${n(layer.height)}" href="${url}" preserveAspectRatio="none"/>`;
  }
  if (layer.type === 'fill') return `<rect x="${n(-layer.width / 2)}" y="${n(-layer.height / 2)}" width="${n(layer.width)}" height="${n(layer.height)}" fill="${esc(layer.color)}"/>`;
  return vector(layer);
}

/** Layer-layer ini digambar bersama lalu ditempel sebagai gambar seukuran dokumen. */
function rasterImage(state, layers, wrapper) {
  const canvas = newCanvas(state.width, state.height);
  drawLayers(canvas.getContext('2d'), layers);
  const url = dataUrl(canvas);
  canvas.width = canvas.height = 0;
  return `<image width="${state.width}" height="${state.height}" href="${url}"${wrapper}/>`;
}

function emit(state, layers, out) {
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    const clipped = [];
    if (layer.type !== 'group') while (layers[i + 1]?.clip && layers[i + 1].type !== 'group') clipped.push(layers[++i]);
    if (!layer.visible) continue;
    if (clipped.length) {
      const base = { ...layer, opacity: 1, blend: 'source-over' };
      out.push(rasterImage(state, [base, ...clipped], look(layer)));
    } else if (layer.type === 'group') {
      if (layer.opacity === 1 && layer.blend === 'source-over') emit(state, layer.children, out);
      else {
        const inner = [];
        emit(state, layer.children, inner);
        out.push(`<g style="isolation:isolate${layer.opacity < 1 ? `;opacity:${n(layer.opacity)}` : ''}${layer.blend !== 'source-over' ? `;mix-blend-mode:${blendName(layer.blend)}` : ''}">${inner.join('')}</g>`);
      }
    } else if (layer.type === 'empty') continue;
    else if (needsRaster(layer)) out.push(rasterImage(state, [{ ...layer, opacity: 1, blend: 'source-over' }], look(layer)));
    else out.push(`<g transform="${matrixAttr(layer)}"${look(layer)}>${leafInner(layer)}</g>`);
  }
}

/** Mengembalikan teks SVG. width/height = ukuran tampil; background null = transparan. */
export function buildSvg(state, width, height, background = null) {
  const body = [];
  emit(state, state.layers, body);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${state.width} ${state.height}" style="isolation:isolate">\n${background ? `<rect width="${state.width}" height="${state.height}" fill="${esc(background)}"/>\n` : ''}${body.join('\n')}\n</svg>\n`;
}
