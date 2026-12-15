/**
 * Pembaca PSD (format Photoshop, versi 1) tanpa library.
 * Mendukung: RGB dan Grayscale, 8 dan 16 bit, kompresi RAW / RLE / ZIP / ZIP+prediksi,
 * layer, grup (folder), opacity, mode blend, visibilitas, clipping, dan layer mask.
 * Tidak didukung (dilaporkan ke pengguna): CMYK/Lab/Indexed, 32 bit, PSB (file besar).
 * Teks, shape vektor, smart object dan efek layer dibaca sebagai piksel hasil render Photoshop.
 *
 * Keluaran: struktur polos (tanpa DOM) agar mudah diuji; lihat import-psd.js untuk model dokumen.
 */

export class PsdError extends Error {}

const MODES = { 1: 'Grayscale', 3: 'RGB' };
const MAX_PIXELS = 100e6;
const MAX_SIDE = 30000;

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** PackBits per baris. counts = panjang data terkompresi tiap baris. */
function unpackRows(src, start, counts, rowBytes) {
  const rows = counts.length;
  const out = new Uint8Array(rows * rowBytes);
  let p = start;
  for (let y = 0; y < rows; y++) {
    const end = Math.min(src.length, p + counts[y]);
    let o = y * rowBytes;
    const rowEnd = o + rowBytes;
    while (p < end && o < rowEnd) {
      const n = (src[p++] << 24) >> 24;
      if (n >= 0) {
        const len = Math.min(n + 1, rowEnd - o, end - p);
        out.set(src.subarray(p, p + len), o);
        p += n + 1; o += len;
      } else if (n !== -128) {
        const len = Math.min(1 - n, rowEnd - o);
        out.fill(src[p++], o, o + len);
        o += len;
      }
    }
    p = end;
  }
  return out;
}

/** Satu channel (termasuk 2 byte penanda kompresi) menjadi byte 8-bit, w*h. */
export async function decodeChannel(src, w, h, depth) {
  if (!w || !h) return new Uint8Array(0);
  const comp = (src[0] << 8) | src[1];
  const body = src.subarray(2);
  const bps = depth === 16 ? 2 : 1;
  const rowBytes = w * bps;
  let raw;
  if (comp === 0) raw = body;
  else if (comp === 1) {
    const counts = Array.from({ length: h }, (_, y) => (body[y * 2] << 8) | body[y * 2 + 1]);
    raw = unpackRows(body, h * 2, counts, rowBytes);
  } else if (comp === 2 || comp === 3) {
    raw = await inflate(body);
    if (comp === 3) {
      for (let y = 0; y < h; y++) {
        const row = y * rowBytes;
        if (bps === 1) for (let x = 1; x < w; x++) raw[row + x] = (raw[row + x] + raw[row + x - 1]) & 255;
        else {
          for (let x = 1; x < w; x++) {
            const i = row + x * 2;
            const sum = (((raw[i] << 8) | raw[i + 1]) + ((raw[i - 2] << 8) | raw[i - 1])) & 0xffff;
            raw[i] = sum >> 8; raw[i + 1] = sum & 255;
          }
        }
      }
    }
  } else throw new PsdError(`Kompresi layer tidak dikenal (${comp})`);
  const size = w * h;
  if (raw.length < rowBytes * h) { const padded = new Uint8Array(rowBytes * h); padded.set(raw.subarray(0, rowBytes * h)); raw = padded; }
  if (bps === 1) return raw.length === size ? raw : raw.subarray(0, size);
  const out = new Uint8Array(size);
  for (let i = 0; i < size; i++) out[i] = Math.min(255, Math.round(((raw[i * 2] << 8) | raw[i * 2 + 1]) / 257));
  return out;
}

export async function readPsd(buffer) {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let p = 0;
  const need = (n) => { if (p + n > u8.length) throw new PsdError('File PSD terpotong atau rusak'); };
  const U8 = () => { need(1); return v.getUint8(p++); };
  const U16 = () => { need(2); const x = v.getUint16(p); p += 2; return x; };
  const I16 = () => { need(2); const x = v.getInt16(p); p += 2; return x; };
  const U32 = () => { need(4); const x = v.getUint32(p); p += 4; return x; };
  const I32 = () => { need(4); const x = v.getInt32(p); p += 4; return x; };
  const skip = () => { const n = U32(); need(n); p += n; };
  const tag = () => { need(4); const s = String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]); p += 4; return s; };

  if (u8.length < 26 || tag() !== '8BPS') throw new PsdError('Ini bukan file PSD (header tidak dikenali)');
  const version = U16();
  if (version === 2) throw new PsdError('Format PSB (dokumen besar) belum didukung. Simpan ulang sebagai PSD.');
  if (version !== 1) throw new PsdError('Versi PSD tidak dikenal');
  p += 6;
  const channelCount = U16();
  const height = U32();
  const width = U32();
  const depth = U16();
  const mode = U16();
  if (!MODES[mode]) {
    const names = { 0: 'Bitmap', 2: 'Indexed', 4: 'CMYK', 7: 'Multichannel', 8: 'Duotone', 9: 'Lab' };
    throw new PsdError(`Mode warna ${names[mode] || mode} belum didukung. Ubah ke RGB di Photoshop (Image > Mode > RGB Color) lalu simpan ulang.`);
  }
  if (depth !== 8 && depth !== 16) throw new PsdError(`Kedalaman warna ${depth} bit belum didukung. Gunakan 8 atau 16 bit.`);
  if (!width || !height || width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new PsdError(`Ukuran dokumen ${width}×${height} terlalu besar untuk browser (maksimal ${MAX_PIXELS / 1e6} megapiksel)`);
  }
  skip(); // color mode data
  skip(); // image resources

  const layersLen = U32();
  const layersEnd = p + layersLen;
  const stats = { adjustment: 0, text: 0, effects: 0, blend: 0, nested: 0, smart: 0 };
  let layers = [];

  async function readLayers(end) {
    let count = I16();
    count = Math.abs(count);
    const records = [];
    for (let i = 0; i < count; i++) {
      const rec = { top: I32(), left: I32(), bottom: I32(), right: I32(), channels: [] };
      const n = U16();
      for (let c = 0; c < n; c++) rec.channels.push({ id: I16(), length: U32() });
      if (tag() !== '8BIM') throw new PsdError('Struktur layer PSD tidak valid');
      rec.blend = tag();
      rec.opacity = U8() / 255;
      rec.clip = U8() === 1;
      const flags = U8();
      rec.visible = (flags & 2) === 0;
      p += 1;
      const extraLen = U32();
      const extraEnd = p + extraLen;
      const maskSize = U32();
      if (maskSize) {
        const q = p;
        const top = I32(); const left = I32(); const bottom = I32(); const right = I32();
        const defaultColor = U8(); const mflags = U8();
        rec.maskInfo = { top, left, bottom, right, defaultColor, disabled: !!(mflags & 2), invert: !!(mflags & 4) };
        p = q + maskSize;
      }
      skip(); // blending ranges
      const nameLen = U8();
      rec.name = String.fromCharCode(...u8.subarray(p, p + nameLen));
      p += nameLen + ((4 - ((1 + nameLen) % 4)) % 4);
      rec.section = 0;
      while (p + 12 <= extraEnd) {
        const sig = tag();
        if (sig !== '8BIM' && sig !== '8B64') break;
        const key = tag();
        const len = U32();
        const next = p + len;
        if (key === 'luni' && len >= 4) {
          const n2 = U32();
          const chars = [];
          for (let k = 0; k < n2 && p + 2 <= next; k++) chars.push(U16());
          let s = String.fromCharCode(...chars);
          if (s.endsWith('\0')) s = s.slice(0, -1);
          if (s) rec.name = s;
        } else if ((key === 'lsct' || key === 'lsdk') && len >= 4) rec.section = U32();
        else if (key === 'TySh' || key === 'tySh') rec.text = true;
        else if (key === 'lrFX' || key === 'lfx2' || key === 'lmfx') rec.effects = true;
        else if (key === 'SoLd' || key === 'SoLE' || key === 'PlLd' || key === 'plLd') rec.smart = true;
        else if (['brit', 'levl', 'curv', 'expA', 'vibA', 'hue ', 'hue2', 'blnc', 'blwh', 'phfl', 'mixr', 'clrL', 'nvrt', 'post', 'thrs', 'selc', 'grdm'].includes(key)) rec.adjustment = true;
        p = next;
        // blok tambahan kadang diratakan ke kelipatan 4
        if (p < extraEnd && p + 4 <= u8.length) {
          const s = String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]);
          if (s !== '8BIM' && s !== '8B64') p = Math.min(extraEnd, (p + 3) & ~3);
        }
      }
      p = extraEnd;
      records.push(rec);
    }
    // data piksel tiap channel, berurutan
    for (const rec of records) {
      const w = Math.max(0, rec.right - rec.left);
      const h = Math.max(0, rec.bottom - rec.top);
      rec.width = w; rec.height = h;
      const planes = {};
      for (const ch of rec.channels) {
        need(ch.length);
        const slice = u8.subarray(p, p + ch.length);
        p += ch.length;
        if (ch.length < 2) continue;
        if (ch.id === -2 || ch.id === -3) {
          if (ch.id === -3 || !rec.maskInfo) continue;
          const m = rec.maskInfo;
          const mw = Math.max(0, m.right - m.left);
          const mh = Math.max(0, m.bottom - m.top);
          if (mw * mh && mw * mh <= MAX_PIXELS) rec.maskData = await decodeChannel(slice, mw, mh, depth);
        } else if (w && h) planes[ch.id] = await decodeChannel(slice, w, h, depth);
      }
      rec.planes = planes;
    }
    if (p > end + 4) throw new PsdError('Data layer PSD tidak konsisten');
    return records;
  }

  if (layersLen) {
    const infoLen = U32();
    const infoEnd = p + infoLen;
    if (infoLen) layers = await readLayers(infoEnd);
    p = infoEnd;
    if (p + 4 <= layersEnd) skip(); // global layer mask
    // PSD 16/32 bit menyimpan layer di blok Lr16/Lr32
    while (!layers.length && p + 12 <= layersEnd) {
      const sig = tag();
      if (sig !== '8BIM' && sig !== '8B64') break;
      const key = tag();
      const len = U32();
      const next = p + len;
      if (key === 'Lr16' || key === 'Lr32') { layers = await readLayers(next); break; }
      p = next;
      if (p < layersEnd && p + 4 <= u8.length) {
        const s = String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]);
        if (s !== '8BIM' && s !== '8B64') p = Math.min(layersEnd, (p + 3) & ~3);
      }
    }
  }
  p = layersEnd;
  const imageStart = layersEnd;

  // ---- susun pohon: catatan PSD urut dari bawah ke atas; grup diawali penanda (3) dan ditutup folder (1/2)
  const root = [];
  const stack = [{ children: root }];
  for (const rec of layers) {
    if (rec.section === 3) { stack.push({ children: [] }); continue; }
    if (rec.section === 1 || rec.section === 2) {
      const open = stack.length > 1 ? stack.pop() : { children: [] };
      const group = { kind: 'group', name: rec.name, opacity: rec.opacity, visible: rec.visible, blend: rec.blend, collapsed: rec.section === 2, children: open.children };
      const parent = stack[stack.length - 1];
      if (stack.length > 1) { // model Fodo Touch hanya satu tingkat grup: isi grup bersarang diratakan
        stats.nested++;
        parent.children.push(...group.children);
      } else parent.children.push(group);
      continue;
    }
    if (!rec.width || !rec.height) { if (rec.adjustment) stats.adjustment++; continue; }
    if (rec.adjustment && !rec.planes[0]) { stats.adjustment++; continue; }
    if (rec.text) stats.text++;
    if (rec.effects) stats.effects++;
    if (rec.smart) stats.smart++;
    stack[stack.length - 1].children.push({ kind: 'layer', ...rec });
  }
  // grup yang tidak tertutup (file rusak): ambil isinya apa adanya
  while (stack.length > 1) root.push(...stack.pop().children);

  // gambar gabungan (dipakai hanya bila file tidak punya layer)
  let composite = null;
  if (!root.length && imageStart + 2 <= u8.length) {
    p = imageStart;
    const comp = U16();
    const n = Math.min(channelCount, 4);
    const size = width * height;
    const bps = depth === 16 ? 2 : 1;
    const rowBytes = width * bps;
    const planes = [];
    if (comp === 0) {
      for (let c = 0; c < n; c++) {
        planes.push(await decodeChannel(Uint8Array.from([0, 0, ...u8.subarray(p, p + size * bps)]), width, height, depth));
        p += size * bps;
      }
    } else if (comp === 1) {
      const counts = [];
      for (let i = 0; i < channelCount * height; i++) counts.push(U16());
      for (let c = 0; c < n; c++) {
        const slice = counts.slice(c * height, (c + 1) * height);
        const total = slice.reduce((a, b) => a + b, 0);
        const raw = unpackRows(u8.subarray(p, p + total), 0, slice, rowBytes);
        p += total;
        planes.push(await decodeChannel(Uint8Array.from([0, 0, ...raw]), width, height, depth));
      }
    } else throw new PsdError('PSD tanpa layer dengan kompresi ZIP belum didukung');
    composite = { planes };
  }

  return { width, height, depth, mode: MODES[mode], tree: root, composite, stats, layerCount: layers.length };
}

/** RGBA 8-bit untuk satu layer hasil readPsd. */
export function layerRgba(rec, mode = 'RGB') {
  const { width: w, height: h, planes } = rec;
  const out = new Uint8ClampedArray(w * h * 4);
  const r = planes[0];
  const g = mode === 'Grayscale' ? r : planes[1];
  const b = mode === 'Grayscale' ? r : planes[2];
  const a = planes[-1];
  for (let i = 0, o = 0; i < w * h; i++, o += 4) {
    out[o] = r ? r[i] : 0;
    out[o + 1] = g ? g[i] : 0;
    out[o + 2] = b ? b[i] : 0;
    out[o + 3] = a ? a[i] : 255;
  }
  return out;
}

export function compositeRgba(psd) {
  const { width: w, height: h } = psd;
  const [r, g, b, a] = psd.composite.planes;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, o = 0; i < w * h; i++, o += 4) {
    out[o] = r[i];
    out[o + 1] = (psd.mode === 'Grayscale' ? r : g)[i];
    out[o + 2] = (psd.mode === 'Grayscale' ? r : b)[i];
    out[o + 3] = psd.mode === 'Grayscale' ? (psd.composite.planes[1] ? psd.composite.planes[1][i] : 255) : (a ? a[i] : 255);
  }
  return out;
}
