/**
 * Font dari penyimpanan perangkat. File font (TTF/OTF/WOFF/WOFF2) dipilih pengguna, didaftarkan lewat
 * FontFace API dan disimpan di IndexedDB agar tetap tersedia setelah aplikasi dibuka kembali.
 */
import { listFonts, putFont, deleteFont } from './storage.js';

const EXT = /\.(ttf|otf|woff2?)$/i;
const MAX_BYTES = 25 * 1024 * 1024;
const faces = new Map(); // family -> FontFace
export const fontEvents = new EventTarget();
const changed = () => fontEvents.dispatchEvent(new Event('change'));

export const isFontFile = (file) => EXT.test(file.name);
export const customFonts = () => [...faces.keys()].sort((a, b) => a.localeCompare(b));

/** Nama keluarga font dari nama file: "Roboto-Regular_v2.ttf" -> "Roboto Regular v2". */
export const familyFromFile = (name) => name.replace(EXT, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Font';

async function register(family, buffer) {
  const face = new FontFace(family, buffer);
  await face.load();
  document.fonts.add(face);
  faces.set(family, face);
}

/** Hasil: { added: [family], skipped: [nama], failed: [[nama, alasan]] }. */
export async function addFontFiles(files) {
  const out = { added: [], skipped: [], failed: [] };
  for (const file of files) {
    if (!isFontFile(file)) { out.skipped.push(file.name); continue; }
    if (file.size > MAX_BYTES) { out.failed.push([file.name, 'terlalu besar (maks. 25 MB)']); continue; }
    const family = familyFromFile(file.name);
    if (faces.has(family)) { out.skipped.push(`${file.name} (sudah terpasang)`); continue; }
    try {
      const buffer = await file.arrayBuffer();
      await register(family, buffer.slice(0));
      await putFont({ id: `font:${family}`, family, file: file.name, buffer, size: file.size, addedAt: Date.now() }).catch(() => { out.failed.push([file.name, 'terpasang, tetapi gagal disimpan permanen']); });
      out.added.push(family);
    } catch { out.failed.push([file.name, 'bukan file font yang valid']); }
  }
  if (out.added.length) changed();
  return out;
}

export async function loadSavedFonts() {
  try {
    for (const record of await listFonts()) {
      try { await register(record.family, record.buffer.slice(0)); } catch { /* font rusak: dilewati */ }
    }
  } catch { /* penyimpanan tidak tersedia */ }
  changed();
}

export async function removeFont(family) {
  const face = faces.get(family);
  if (face) document.fonts.delete(face);
  faces.delete(family);
  try { await deleteFont(`font:${family}`); } catch { /* sudah hilang */ }
  changed();
}
