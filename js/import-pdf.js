/**
 * Impor PDF: satu halaman dirender menjadi SATU layer gambar pada kanvas seukuran halaman.
 * Rendering memakai pdf.js (Mozilla, Apache-2.0) dari folder vendor/, dimuat hanya saat PDF dibuka.
 * Teks dan vektor jadi piksel (tidak bisa diedit sebagai teks).
 */
import { el } from './utils.js';
import { openDialog, field } from './ui.js';
import { newCanvas } from './paint.js';

export const isPdfFile = (file) => /\.pdf$/i.test(file.name) || file.type === 'application/pdf';

const MAX_AREA = 4096 * 4096;
let lib;

/** Memuat pdf.js: sudah tertanam (versi satu file) atau dari vendor/. */
export function loadPdfJs() {
  lib ??= new Promise((resolve, reject) => {
    const ready = () => {
      const l = window.pdfjsLib;
      if (!l) { lib = null; reject(new Error('Pustaka PDF tidak termuat')); return; }
      const inline = document.getElementById('pdf-worker-src');
      l.GlobalWorkerOptions.workerSrc = inline
        ? URL.createObjectURL(new Blob([inline.textContent], { type: 'text/javascript' }))
        : new URL('vendor/pdf.worker.min.js', document.baseURI).href;
      resolve(l);
    };
    if (window.pdfjsLib) { ready(); return; }
    const script = document.createElement('script');
    script.src = 'vendor/pdf.min.js';
    script.onload = ready;
    script.onerror = () => { lib = null; reject(new Error('Pustaka PDF gagal dimuat')); };
    document.head.append(script);
  });
  return lib;
}

export async function openPdf(file) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  try { return await pdfjs.getDocument({ data, isEvalSupported: false }).promise; }
  catch (error) {
    if (error?.name === 'PasswordException') throw new Error('PDF ini dikunci dengan kata sandi. Buka kuncinya dulu.');
    throw new Error('PDF tidak bisa dibaca (rusak atau format tidak umum)');
  }
}

/** Ukuran piksel hasil render: dpi dibatasi agar tidak melebihi batas memori. */
export function pixelSize(page, dpi, maxSide) {
  const base = page.getViewport({ scale: 1 });
  let scale = dpi / 72;
  const limit = Math.min(maxSide / Math.max(base.width, base.height), Math.sqrt(MAX_AREA / (base.width * base.height)));
  const capped = scale > limit;
  if (capped) scale = limit;
  return { scale, width: Math.max(1, Math.round(base.width * scale)), height: Math.max(1, Math.round(base.height * scale)), capped, pt: [base.width, base.height] };
}

export async function renderPage(page, scale) {
  const viewport = page.getViewport({ scale });
  const canvas = newCanvas(Math.round(viewport.width), Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  await page.render({ canvasContext: ctx, viewport, background: 'rgb(255,255,255)' }).promise;
  const bitmap = await createImageBitmap(canvas);
  canvas.width = canvas.height = 0;
  return bitmap;
}

/** Dialog pilih halaman + resolusi. Hasil: {bitmap, name, notes} atau null bila dibatalkan. */
export async function importPdf(file, maxSide) {
  const pdf = await openPdf(file);
  try {
    const pages = pdf.numPages;
    const page = el('input', { type: 'number', min: 1, max: pages, value: 1, 'data-pdf-page': '' });
    const dpi = el('select', { 'data-pdf-dpi': '' },
      el('option', { value: '72' }, 'Ukuran asli PDF (72 dpi)'),
      el('option', { value: '150', selected: true }, 'Sedang (150 dpi)'),
      el('option', { value: '300' }, 'Tinggi (300 dpi)'));
    const info = el('p', { class: 'hint', 'data-pdf-info': '' }, 'Menghitung ukuran…');
    let token = 0;
    const update = async () => {
      const mine = ++token;
      const n = Math.min(pages, Math.max(1, Math.round(Number(page.value)) || 1));
      const size = pixelSize(await pdf.getPage(n), Number(dpi.value), maxSide);
      if (mine !== token) return;
      info.textContent = `Halaman ${n} dari ${pages}: ${Math.round(size.pt[0])}×${Math.round(size.pt[1])} pt → kanvas ${size.width}×${size.height} px${size.capped ? ' (dibatasi agar hemat memori)' : ''}`;
    };
    page.addEventListener('input', update);
    dpi.addEventListener('change', update);
    update();
    const ok = await openDialog({
      title: 'Buka PDF',
      confirm: 'Buka',
      body: [
        el('p', {}, pages > 1 ? `PDF berisi ${pages} halaman. Satu halaman dibuka sebagai satu layer gambar.` : 'Halaman dirender menjadi satu layer gambar.'),
        pages > 1 && field('Halaman', page),
        field('Resolusi', dpi),
        info,
      ],
    });
    if (!ok) return null;
    const n = Math.min(pages, Math.max(1, Math.round(Number(page.value)) || 1));
    const p = await pdf.getPage(n);
    const size = pixelSize(p, Number(dpi.value), maxSide);
    const bitmap = await renderPage(p, size.scale);
    const base = file.name.replace(/\.[^.]+$/, '') || 'PDF';
    return { bitmap, name: pages > 1 ? `${base} (hal ${n})` : base, capped: size.capped };
  } finally { pdf.destroy(); }
}
