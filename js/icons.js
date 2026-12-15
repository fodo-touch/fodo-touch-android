const P = {
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
  crop: 'M6 2v16h16M2 6h16v16',
  brush: 'M14 4l6 6-8 8-6-6zM6 12c-3 1-2 6-4 8 4 1 9 0 10-2',
  eraser: 'M4 15L14 5l6 6-9 9H8zM9 10l6 6M11 20h10',
  heal: 'M4.5 13.5l9-9a4.2 4.2 0 016 6l-9 9a4.2 4.2 0 01-6-6zM9 9l6 6M12 12h.01',
  stamp: 'M9 4h6l-1 8h4l1 4H5l1-4h4zM5 20h14',
  select: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M11 4h2M11 20h2M4 11v2M20 11v2',
  lasso: 'M12 4c5 0 9 2.500 9 6s-4 6-9 6-9-2.500-9-6 4-6 9-6zM7 15c-2 2 0 4 1 3s0-3-2-1-1 4 0 5',
  wand: 'M4 20L15 9M15 3v3M19 9h3M18 6l2-2M12 6l-2-2M18 12l2 2',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  bgremove: 'M12 4.500a3 3 0 100 6 3 3 0 000-6zM6 20c0-3.500 2.500-5.500 6-5.500s6 2 6 5.500M3 3h2M19 3h2M3 21h2M19 21h2M3 3v2M21 3v2M3 19v2M21 19v2',
  fill: 'M5 5h14v14H5zM9 9l1.200 2.800L13 13l-2.800 1.200L9 17l-1.200-2.800L5 13l2.800-1.200zM15 8.500v2M14 9.500h2',
  pen: 'M12 19l7-7 3 3-7 7zM18 13l-1.500-7.500L2 2l3.500 14.500L13 18zM2 2l7.600 7.600M11 11m-1.500 0a1.500 1.500 0 103 0 1.500 1.500 0 10-3 0',
  shape: 'M3 11h10v10H3zM16 3a5 5 0 100 10 5 5 0 000-10z',
  gradient: 'M3 3h18v18H3zM8 3v18M12 3v18M15 3v18M17 3v18',
  eyedropper: 'M14 5l5 5M16 3a2.800 2.800 0 014 4l-3 3-4-4zM13 7l-9 9v4h4l9-9',
  zoom: 'M10.500 4a6.500 6.500 0 100 13 6.500 6.500 0 000-13zM15.500 15.500L21 21M8 10.500h5M10.500 8v5',
  hand: 'M8 12V6a1.500 1.500 0 013 0v5-7a1.500 1.500 0 013 0v7-5.500a1.500 1.500 0 013 0V13l1-2a1.600 1.600 0 013 1l-3 7c-1 2-3 3-5 3h-1c-2 0-3-1-4-2l-4-5c-1-1.500 1-3 2-2z',
  instagram: 'M8 3h8a5 5 0 015 5v8a5 5 0 01-5 5H8a5 5 0 01-5-5V8a5 5 0 015-5zM12 8a4 4 0 100 8 4 4 0 000-8zM17.200 6.800h.01',
  tiktok: 'M14 3v11.500a3.500 3.500 0 11-3.500-3.500M14 3c.300 2.500 2 4.200 4.800 4.400',
  undo: 'M9 6L4 11l5 5M4 11h10a6 6 0 016 6v1',
  redo: 'M15 6l5 5-5 5M20 11H10a6 6 0 00-6 6v1',
  save: 'M5 3h11l5 5v13H3V3zM7 3v6h9M7 21v-7h10v7',
  export: 'M12 15V3M7 8l5-5 5 5M4 15v6h16v-6',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.500v5M8 14.500v5',
  image: 'M3 4h18v16H3zM3 17l5-5 4 4 3-3 6 6M15.500 9h.01',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  snap: 'M12 3v18M3 12h18M5 5h4M5 5v4M19 5h-4M19 5v4M5 19h4M5 19v-4M19 19h-4M19 19v-4',
  grid: 'M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  sliders: 'M6 3v18M12 3v18M18 3v18M3 15h6M9 8h6M15 13h6',
  props: 'M4 6h16M4 12h16M4 18h10',
  history: 'M3 12a9 9 0 103-6.700L3 8M3 3v5h5M12 7v5l4 2',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7zM12 9a3 3 0 100 6 3 3 0 000-6z',
  eyeOff: 'M3 3l18 18M10 5.200A9.700 9.700 0 0112 5c6 0 10 7 10 7a17 17 0 01-3 3.700M6 6.800C3.500 8.700 2 12 2 12s4 7 10 7a9.500 9.500 0 004-.900',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 018 0v4',
  unlock: 'M5 11h14v10H5zM8 11V7a4 4 0 017.500-2',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  copy: 'M8 8h13v13H8zM16 8V3H3v13h5',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  rename: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  merge: 'M7 4v4l5 5 5-5V4M12 13v7M8 16l4 4 4-4',
  group: 'M3 6h7l2 2h9v11H3z',
  ungroup: 'M3 6h7l2 2h9v11H3zM9 13.500h6',
  flatten: 'M4 5h16M4 10h16M12 12v6M9 15l3 3 3-3M4 21h16',
  open: 'M6 9l6 6 6-6',
  closed: 'M9 6l6 6-6 6',
};

const LOGO = '<img src="assets/icons/logo.svg" alt="" class="app-logo-icon">';

export function icon(name) {
  if (name === 'logo') return LOGO;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[name]}"/></svg>`;
}

/** Mengisi semua elemen [data-icon]; teks yang sudah ada dipertahankan. */
export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((node) => {
    node.insertAdjacentHTML('afterbegin', icon(node.dataset.icon));
    delete node.dataset.icon;
  });
}
