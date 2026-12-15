/**
 * Penulis PDF minimal: satu halaman berisi gambar JPEG hasil render dokumen.
 * Ukuran halaman = piksel × 0.75 pt (96 dpi), jadi tampil sebesar ukuran aslinya.
 */
const text = (s) => new TextEncoder().encode(s);
const num = (v) => String(Math.round(v * 100) / 100);

/** jpeg: Uint8Array JPEG (RGB). Mengembalikan Blob application/pdf. */
export function buildPdf(jpeg, pxWidth, pxHeight) {
  const w = num(pxWidth * 0.75);
  const h = num(pxHeight * 0.75);
  const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  const parts = [];
  const offsets = [];
  let size = 0;
  const push = (chunk) => { const bytes = typeof chunk === 'string' ? text(chunk) : chunk; parts.push(bytes); size += bytes.length; };
  const object = (n, ...body) => { offsets[n] = size; push(`${n} 0 obj\n`); body.forEach(push); push('\nendobj\n'); };

  push('%PDF-1.4\n%âãÏÓ\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  object(4, `<< /Type /XObject /Subtype /Image /Width ${pxWidth} /Height ${pxHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    jpeg, '\nendstream');
  object(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  const xref = size;
  push(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => `${String(offsets[n]).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
