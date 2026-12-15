/**
 * Menyerahkan file ke pengguna.
 *  - dijalankan sendiri     : tautan unduhan biasa, plus "Bagikan" bila perangkat mendukung
 *  - halaman terbitan Claude: unduhan langsung diblokir, harus lewat kemampuan `downloads`
 */
import { toast } from './ui.js';
import { el } from './utils.js';

const hosted = !!window.claude?.use;
const hostDownloads = hosted ? window.claude.use('downloads') : null;

export async function deliverFile(blob, filename) {
  if (hosted) {
    const downloads = await hostDownloads;
    if (!downloads) { toast('Tampilan ini tidak bisa menyimpan file'); return; }
    try {
      await downloads.save({ filename, data: blob });
      toast('File disimpan');
    } catch (error) {
      const messages = {
        declined: 'Unduhan dibatalkan',
        host_unavailable: 'Aplikasi ini tidak bisa menyimpan file. Buka halaman di browser.',
        rate_limited: 'Tunggu sebentar lalu coba lagi',
        too_large: 'File terlalu besar. Perkecil resolusi ekspor.',
      };
      toast(messages[error?.code] || 'Gagal menyimpan file');
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('Unduhan dimulai');
}

export function shareButton(blob, filename) {
  if (hosted || !navigator.canShare) return null;
  const files = [new File([blob], filename, { type: blob.type })];
  if (!navigator.canShare({ files })) return null;
  return el('button', {
    type: 'button', class: 'btn small field',
    onclick: () => navigator.share({ files }).catch(() => {}),
  }, 'Bagikan…');
}
