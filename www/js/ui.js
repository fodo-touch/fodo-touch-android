/** Elemen antarmuka umum: toast, dialog, tab panel. */
import { $, $$, el } from './utils.js';

let toastTimer;
export function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 2600);
}

/** Dialog modal. Hasil: true (konfirmasi), 'extra' (tombol tambahan), atau false. */
export function openDialog({ title, body, confirm = 'OK', cancel = 'Batal', extra }) {
  const dialog = $('#dialog');
  if (dialog.open) return Promise.resolve(false);
  const onsubmit = (e) => { e.preventDefault(); dialog.close('ok'); };
  const form = el('form', { onsubmit },
    el('h2', {}, title), ...[body].flat(),
    el('div', { class: 'dialog-actions' },
      extra && el('button', { type: 'button', class: 'btn small', onclick: () => dialog.close('extra') }, extra),
      cancel && el('button', { type: 'button', class: 'btn small', onclick: () => dialog.close('') }, cancel),
      el('button', { class: 'btn small primary' }, confirm)));
  dialog.replaceChildren(form);
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'extra' ? 'extra' : dialog.returnValue === 'ok'), { once: true });
  });
}

export const field = (label, control) => el('label', { class: 'field' }, label, control);

/** Tab panel kanan. Di ponsel potret, mengetuk tab yang aktif menutup laci. */
export function setupTabs() {
  const panel = $('#panel');
  const buttons = $$('[data-tab]', panel);
  const drawer = matchMedia('(max-width: 760px) and (orientation: portrait), (max-width: 560px)');
  let current = 'layers';

  const paint = () => {
    const collapsed = panel.classList.contains('collapsed');
    buttons.forEach((b) => {
      const selected = b.dataset.tab === current;
      b.setAttribute('aria-selected', String(selected));
      b.setAttribute('aria-expanded', String(selected && !(drawer.matches && collapsed)));
      $(`#tab-${b.dataset.tab}`).hidden = !selected;
    });
  };
  buttons.forEach((b) => b.addEventListener('click', () => {
    if (drawer.matches && b.dataset.tab === current) panel.classList.toggle('collapsed');
    else panel.classList.remove('collapsed');
    current = b.dataset.tab;
    paint();
  }));
  if (drawer.matches) panel.classList.add('collapsed');
  paint();
}
