/** Kelola font pengguna: tambah dari file/folder perangkat, lihat contoh, hapus. */
import { el } from './utils.js';
import { openDialog } from './ui.js';
import { addFontFiles, customFonts, fontEvents, removeFont, isFontFile } from './fonts.js';
import { familyCss } from './shapes.js';

export function openFontManager() {
  const status = el('p', { class: 'note', role: 'status', 'data-font-status': '' });
  const list = el('div', { class: 'font-list', 'data-font-list': '' });
  const filesInput = el('input', { type: 'file', multiple: true, hidden: true, 'data-font-files': '' });
  const folderInput = el('input', { type: 'file', multiple: true, hidden: true, webkitdirectory: '', 'data-font-folder': '' });

  const paint = () => {
    const names = customFonts();
    list.replaceChildren(...(names.length
      ? names.map((family) => el('div', { class: 'font-row' },
        el('span', { class: 'font-sample', style: `font-family:${familyCss(family)}` }, 'Aa Bb 123'),
        el('span', { class: 'font-name' }, family),
        el('button', { type: 'button', class: 'btn small', 'aria-label': `Hapus font ${family}`, onclick: () => removeFont(family) }, 'Hapus')))
      : [el('p', { class: 'note' }, 'Belum ada font tambahan.')]));
  };
  const add = async (files) => {
    const all = [...files];
    const fonts = all.filter(isFontFile);
    if (!fonts.length) { status.textContent = all.length ? 'Tidak ada file font (.ttf, .otf, .woff, .woff2) di pilihan itu.' : ''; return; }
    status.textContent = 'Memasang font…';
    const r = await addFontFiles(fonts);
    const parts = [];
    if (r.added.length) parts.push(`${r.added.length} font ditambahkan`);
    if (r.skipped.length) parts.push(`${r.skipped.length} dilewati`);
    if (r.failed.length) parts.push(`gagal: ${r.failed.map(([n, why]) => `${n} (${why})`).join(', ')}`);
    status.textContent = parts.join('. ') || 'Tidak ada perubahan.';
  };
  filesInput.addEventListener('change', async () => { await add(filesInput.files); filesInput.value = ''; });
  folderInput.addEventListener('change', async () => { await add(folderInput.files); folderInput.value = ''; });
  const onChange = () => paint();
  fontEvents.addEventListener('change', onChange);
  paint();

  const promise = openDialog({
    title: 'Font saya',
    cancel: null,
    confirm: 'Selesai',
    body: [
      el('p', {}, 'Tambahkan file font dari penyimpanan perangkat. Font tersimpan di browser ini dan muncul di pilihan font teks.'),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'btn small primary', 'data-action-font-files': '', onclick: () => filesInput.click() }, 'Pilih file font…'),
        el('button', { type: 'button', class: 'btn small', 'data-action-font-folder': '', onclick: () => folderInput.click() }, 'Pilih folder…')),
      el('p', { class: 'note' }, 'Pilih folder bekerja di Chrome/Edge desktop; di ponsel pilih beberapa file sekaligus. Format: TTF, OTF, WOFF, WOFF2.'),
      filesInput, folderInput, status, list,
    ],
  });
  promise.then(() => fontEvents.removeEventListener('change', onChange));
  return promise;
}
