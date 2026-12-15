/**
 * Menerjemahkan pointer (mouse, sentuh, stylus) menjadi:
 *  - 1 pointer  : diteruskan ke alat aktif
 *  - 2 pointer  : pinch zoom + geser (aksi alat yang sedang berjalan dibatalkan)
 *  - wheel      : zoom; Shift + wheel: geser
 *  - Spasi / tombol tengah + drag : geser
 */
const SLOP = 4; // piksel; di bawah ini dianggap ketukan

export function attachGestures(view, getTool, context) {
  const canvas = view.canvas;
  const pointers = new Map();
  let stroke = null; // { id, tool, start, last, moved, panning }
  let pinch = null;
  let space = false;

  const info = (event, screen) => ({
    screen,
    doc: view.toDoc(screen),
    dx: screen.x - stroke.last.x,
    dy: screen.y - stroke.last.y,
    alt: event.altKey,
    moved: stroke.moved,
    // tekanan hanya berarti untuk stylus
    pressure: event.pointerType === 'pen' && event.pressure ? Math.max(0.15, event.pressure) : 1,
  });

  const pinchState = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  };

  const cancelStroke = () => {
    if (stroke && !stroke.panning) stroke.tool.cancel?.(context);
    stroke = null;
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button > 1) return;
    document.activeElement?.blur?.();
    try { canvas.setPointerCapture(event.pointerId); } catch { /* pointer sintetis */ }
    const screen = view.toLocal(event);
    pointers.set(event.pointerId, screen);
    if (pointers.size === 2) { cancelStroke(); pinch = pinchState(); return; }
    if (pointers.size > 2) return;
    const panning = space || event.button === 1;
    stroke = { id: event.pointerId, tool: getTool(), start: screen, last: screen, moved: false, panning };
    if (!panning) stroke.tool.down?.(context, info(event, screen));
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    const screen = view.toLocal(event);
    pointers.set(event.pointerId, screen);
    if (pinch && pointers.size >= 2) {
      const now = pinchState();
      view.panBy(now.x - pinch.x, now.y - pinch.y);
      view.zoomAt(now.d / pinch.d, now.x, now.y);
      pinch = now;
      return;
    }
    if (!stroke || stroke.id !== event.pointerId) return;
    if (!stroke.moved && Math.hypot(screen.x - stroke.start.x, screen.y - stroke.start.y) > SLOP) stroke.moved = true;
    if (stroke.panning) view.panBy(screen.x - stroke.last.x, screen.y - stroke.last.y);
    else stroke.tool.move?.(context, info(event, screen));
    stroke.last = screen;
  });

  const end = (event) => {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size < 2) pinch = null;
    if (!stroke || stroke.id !== event.pointerId) return;
    if (event.type === 'pointercancel') cancelStroke();
    else {
      if (!stroke.panning) stroke.tool.up?.(context, info(event, view.toLocal(event)));
      stroke = null;
    }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : 1;
    if (event.shiftKey) { view.panBy(-(event.deltaX || event.deltaY) * unit, 0); return; }
    const p = view.toLocal(event);
    const speed = event.ctrlKey ? 0.01 : 0.0015;
    view.zoomAt(Math.exp(-event.deltaY * unit * speed), p.x, p.y);
  }, { passive: false });

  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || event.target.closest?.('input, textarea, select, button, dialog')) return;
    space = true;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => { if (event.code === 'Space') space = false; });
  window.addEventListener('blur', () => { space = false; });
}
