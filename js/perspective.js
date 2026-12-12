/**
 * Perspective. Canvas 2D tidak mendukungnya, jadi:
 *  - pratinjau  : gambar dipecah menjadi segitiga-segitiga kecil (cepat, perkiraan)
 *  - penerapan  : dihitung per piksel dengan homografi (akurat), hasil menjadi layer gambar
 */
import { boundsOf } from './transform.js';
import { newCanvas } from './paint.js';

const MAX_AREA = 4096 * 4096;

/** Homografi dari persegi satuan ke quad [kiri-atas, kanan-atas, kanan-bawah, kiri-bawah]. */
export function homography([p0, p1, p2, p3]) {
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den;
  const h = (dx1 * dy3 - dx3 * dy1) / den;
  return [p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x,
    p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y, g, h, 1];
}

const project = (m, u, v) => {
  const w = m[6] * u + m[7] * v + 1;
  return { x: (m[0] * u + m[1] * v + m[2]) / w, y: (m[3] * u + m[4] * v + m[5]) / w };
};

/** Quad harus cembung agar hasilnya masuk akal. */
export function isConvex(quad) {
  const signs = quad.map((a, i) => {
    const b = quad[(i + 1) % 4];
    const c = quad[(i + 2) % 4];
    return Math.sign((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x));
  });
  return signs.every((s) => s !== 0 && s === signs[0]);
}

function triangle(ctx, image, s, d) {
  const [s0, s1, s2] = s;
  const den = (s1.x - s0.x) * (s2.y - s0.y) - (s2.x - s0.x) * (s1.y - s0.y);
  const solve = (k) => {
    const a = ((d[1][k] - d[0][k]) * (s2.y - s0.y) - (d[2][k] - d[0][k]) * (s1.y - s0.y)) / den;
    const b = ((d[2][k] - d[0][k]) * (s1.x - s0.x) - (d[1][k] - d[0][k]) * (s2.x - s0.x)) / den;
    return [a, b, d[0][k] - a * s0.x - b * s0.y];
  };
  const [a, c, e] = solve('x');
  const [b, dd, f] = solve('y');
  const cx = (d[0].x + d[1].x + d[2].x) / 3;
  const cy = (d[0].y + d[1].y + d[2].y) / 3;
  ctx.save();
  ctx.beginPath();
  // sedikit diperbesar agar tidak ada celah antar segitiga
  d.forEach((p, i) => {
    const len = Math.hypot(p.x - cx, p.y - cy) || 1;
    ctx[i ? 'lineTo' : 'moveTo'](p.x + ((p.x - cx) / len), p.y + ((p.y - cy) / len));
  });
  ctx.clip();
  ctx.transform(a, b, c, dd, e, f);
  ctx.drawImage(image, 0, 0);
  ctx.restore();
}

export function drawWarped(ctx, image, quad, steps = 10) {
  const m = homography(quad);
  for (let j = 0; j < steps; j++) {
    for (let i = 0; i < steps; i++) {
      const uv = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([u, v]) => [u / steps, v / steps]);
      const src = uv.map(([u, v]) => ({ x: u * image.width, y: v * image.height }));
      const dst = uv.map(([u, v]) => project(m, u, v));
      triangle(ctx, image, [src[0], src[1], src[2]], [dst[0], dst[1], dst[2]]);
      triangle(ctx, image, [src[0], src[2], src[3]], [dst[0], dst[2], dst[3]]);
    }
  }
}

/** Mengembalikan { canvas, left, top } atau null bila hasilnya terlalu besar. */
export function warpImage(image, quad) {
  const box = boundsOf(quad);
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  if (width < 1 || height < 1 || width * height > MAX_AREA) return null;

  const { width: sw, height: sh } = image;
  const source = newCanvas(sw, sh).getContext('2d', { willReadFrequently: true });
  source.drawImage(image, 0, 0);
  const src = source.getImageData(0, 0, sw, sh).data;
  const out = new ImageData(width, height);

  // matriks balik (adjugate): dokumen -> persegi satuan
  const [a, b, c, d, e, f, g, h, i] = homography(quad);
  const inv = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = box.left + x + 0.5;
      const py = box.top + y + 0.5;
      const w = inv[6] * px + inv[7] * py + inv[8];
      const u = ((inv[0] * px + inv[1] * py + inv[2]) / w) * sw - 0.5;
      const v = ((inv[3] * px + inv[4] * py + inv[5]) / w) * sh - 0.5;
      if (u <= -1 || v <= -1 || u >= sw || v >= sh) continue;
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const fx = u - x0;
      const fy = v - y0;
      let alpha = 0, r = 0, gg = 0, bb = 0;
      // bilinear dengan alpha premultiplied
      for (let n = 0; n < 4; n++) {
        const sx = x0 + (n & 1);
        const sy = y0 + (n >> 1);
        if (sx < 0 || sy < 0 || sx >= sw || sy >= sh) continue;
        const k = (sy * sw + sx) * 4;
        const weight = ((n & 1) ? fx : 1 - fx) * ((n >> 1) ? fy : 1 - fy) * src[k + 3];
        alpha += weight;
        r += src[k] * weight;
        gg += src[k + 1] * weight;
        bb += src[k + 2] * weight;
      }
      if (!alpha) continue;
      const o = (y * width + x) * 4;
      out.data[o] = r / alpha;
      out.data[o + 1] = gg / alpha;
      out.data[o + 2] = bb / alpha;
      out.data[o + 3] = alpha;
    }
  }
  const canvas = newCanvas(width, height);
  canvas.getContext('2d').putImageData(out, 0, 0);
  return { canvas, left: box.left, top: box.top };
}
