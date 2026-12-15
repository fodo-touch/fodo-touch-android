/**
 * Registry alat. Implementasi tiap alat ada di js/tools/.
 * Kait opsional: down/move/up/cancel(context, e), overlay(context, ctx), options(context),
 * activate/deactivate(context). e = { screen, doc, dx, dy, alt, moved, pressure }
 */
import { hand, zoom, eyedropper } from './tools/basic.js';
import { move } from './tools/move.js';
import { crop } from './tools/crop.js';
import { brush, eraser, clone, heal } from './tools/paint.js';
import { lasso } from './tools/lasso.js';
import { wand } from './tools/wand.js';
import { select } from './tools/select.js';
import { text } from './tools/text.js';
import { shape } from './tools/shape.js';
import { pen } from './tools/pen.js';
import { gradient } from './tools/gradient.js';
import { bgremove } from './tools/bgremove.js';
import { fill } from './tools/fill.js';

const tool = (impl, props) => Object.assign(impl, props);

export const TOOLS = [
  tool(move, { id: 'move', label: 'Move', icon: 'move', key: 'v', cursor: 'move' }),
  tool(crop, { id: 'crop', label: 'Crop', icon: 'crop', key: 'c', cursor: 'crosshair' }),
  tool(brush, { id: 'brush', label: 'Brush', icon: 'brush', key: 'b', cursor: 'crosshair' }),
  tool(eraser, { id: 'eraser', label: 'Eraser', icon: 'eraser', key: 'e', cursor: 'crosshair' }),
  tool(heal, { id: 'heal', label: 'Healing', icon: 'heal', key: 'j', cursor: 'crosshair' }),
  tool(clone, { id: 'clone', label: 'Clone Stamp', icon: 'stamp', key: 's', cursor: 'crosshair' }),
  tool(select, { id: 'select', label: 'Selection', icon: 'select', key: 'm', cursor: 'crosshair' }),
  tool(lasso, { id: 'lasso', label: 'Lasso', icon: 'lasso', key: 'l', cursor: 'crosshair' }),
  tool(wand, { id: 'wand', label: 'Magic Wand', icon: 'wand', key: 'w', cursor: 'crosshair' }),
  tool(bgremove, { id: 'bgremove', label: 'Hapus Latar', icon: 'bgremove', key: 'k', cursor: 'crosshair' }),
  tool(fill, { id: 'fill', label: 'Isi Otomatis', icon: 'fill', key: 'f', cursor: 'crosshair' }),
  tool(text, { id: 'text', label: 'Teks', icon: 'text', key: 't', cursor: 'text' }),
  tool(shape, { id: 'shape', label: 'Shape', icon: 'shape', key: 'u', cursor: 'crosshair' }),
  tool(pen, { id: 'pen', label: 'Pen', icon: 'pen', key: 'p', cursor: 'crosshair' }),
  tool(gradient, { id: 'gradient', label: 'Gradient', icon: 'gradient', key: 'g', cursor: 'crosshair' }),
  tool(eyedropper, { id: 'eyedropper', label: 'Eyedropper', icon: 'eyedropper', key: 'i', cursor: 'crosshair' }),
  tool(zoom, { id: 'zoom', label: 'Zoom', icon: 'zoom', key: 'z', cursor: 'zoom-in' }),
  tool(hand, { id: 'hand', label: 'Hand', icon: 'hand', key: 'h', cursor: 'grab' }),
];
