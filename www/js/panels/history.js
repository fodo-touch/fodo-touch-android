import { $, el } from '../utils.js';

export function createHistoryPanel({ store }) {
  const root = $('#tab-history');
  function render() {
    const { entries, index, limit, trimmed } = store.history;
    root.replaceChildren(
      el('p', { class: 'note' }, `Ketuk langkah untuk kembali. Maksimal ${limit} langkah.${trimmed ? ' Langkah terlama sudah dibuang untuk menghemat memori.' : ''}`),
      ...entries.map((entry, i) => el('button', {
        type: 'button', class: `history-item${i > index ? ' future' : ''}`, 'aria-current': String(i === index),
        onclick: () => store.jump(i),
      }, el('span', {}, String(i + 1)), entry.label)));
  }
  return { render };
}
