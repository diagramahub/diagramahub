/**
 * Ink drawn over presentation slides (pen, highlighter, eraser).
 *
 * Points are stored relative to the drawn diagram, not to the screen: x and y
 * are both divided by the diagram's on-screen width, from its top-left
 * corner. The diagram keeps its aspect ratio when the window resizes or goes
 * full screen, so the marks stay on the same shapes.
 */

export type InkTool = 'cursor' | 'pen' | 'highlighter' | 'laser' | 'eraser';
export type InkPoint = [number, number];

export interface InkStroke {
  id: string;
  tool: 'pen' | 'highlighter';
  color: string;
  /** Line width in the same unit as the points. */
  width: number;
  points: InkPoint[];
}

/** Box the ink is anchored to, in local px of the slide layer. */
export interface InkFrame {
  left: number;
  top: number;
  width: number;
}

/** Strokes of one slide and the states to go back to with undo. */
export interface InkSlide {
  strokes: InkStroke[];
  past: InkStroke[][];
}

export const INK_COLORS = [
  { id: 'red', value: '#ef4444' },
  { id: 'yellow', value: '#facc15' },
  { id: 'green', value: '#22c55e' },
  { id: 'blue', value: '#3b82f6' },
  { id: 'purple', value: '#a855f7' },
  { id: 'black', value: '#111827' },
  { id: 'white', value: '#ffffff' },
] as const;

export const PEN_SIZES = [
  { id: 'thin', px: 2 },
  { id: 'medium', px: 4 },
  { id: 'thick', px: 8 },
] as const;

export const HIGHLIGHTER_PX = 22;
export const ERASER_PX = 14;
/** Points closer than this (screen px) to the previous one are skipped. */
export const MIN_POINT_GAP_PX = 1.5;
const HISTORY_LIMIT = 50;

/**
 * Box of the drawing inside an `<svg>` fitted with `xMidYMid meet`: the
 * element fills `box`, the drawing keeps the viewBox's aspect ratio, centered.
 */
export function contentFrame(
  box: { left: number; top: number; width: number; height: number },
  viewBoxWidth: number,
  viewBoxHeight: number,
): InkFrame {
  if (!(viewBoxWidth > 0 && viewBoxHeight > 0 && box.width > 0 && box.height > 0)) {
    return { left: box.left, top: box.top, width: box.width };
  }
  const scale = Math.min(box.width / viewBoxWidth, box.height / viewBoxHeight);
  const width = viewBoxWidth * scale;
  const height = viewBoxHeight * scale;
  return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width };
}

export function toInk(frame: InkFrame, x: number, y: number): InkPoint {
  return [(x - frame.left) / frame.width, (y - frame.top) / frame.width];
}

export function fromInk(frame: InkFrame, [x, y]: InkPoint): InkPoint {
  return [frame.left + x * frame.width, frame.top + y * frame.width];
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** SVG path through `points` (px), smoothed with quadratic curves through the midpoints. */
export function inkPath(points: InkPoint[]): string {
  if (points.length === 0) return '';
  const [x0, y0] = points[0];
  if (points.length === 1) return `M${fmt(x0)} ${fmt(y0)}l0.01 0`; // a dot, with round caps
  if (points.length === 2) return `M${fmt(x0)} ${fmt(y0)}L${fmt(points[1][0])} ${fmt(points[1][1])}`;
  let d = `M${fmt(x0)} ${fmt(y0)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += `Q${fmt(x)} ${fmt(y)} ${fmt((x + nx) / 2)} ${fmt((y + ny) / 2)}`;
  }
  const [lx, ly] = points[points.length - 1];
  return `${d}L${fmt(lx)} ${fmt(ly)}`;
}

export function distanceToSegment(p: InkPoint, a: InkPoint, b: InkPoint): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function touches(stroke: InkStroke, p: InkPoint, radius: number): boolean {
  const reach = radius + stroke.width / 2;
  const pts = stroke.points;
  if (pts.length === 1) return Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) <= reach;
  for (let i = 1; i < pts.length; i++) {
    if (distanceToSegment(p, pts[i - 1], pts[i]) <= reach) return true;
  }
  return false;
}

/** Strokes left after erasing at `p`; the same array when nothing was hit. */
export function eraseAt(strokes: InkStroke[], p: InkPoint, radius: number): InkStroke[] {
  const kept = strokes.filter((stroke) => !touches(stroke, p, radius));
  return kept.length === strokes.length ? strokes : kept;
}

const EMPTY: InkSlide = { strokes: [], past: [] };

/** Replace the strokes of a slide, keeping the previous ones for undo. */
export function commitInk(slide: InkSlide | undefined, strokes: InkStroke[]): InkSlide {
  const current = slide ?? EMPTY;
  if (strokes === current.strokes) return current;
  return { strokes, past: [...current.past, current.strokes].slice(-HISTORY_LIMIT) };
}

export function undoInk(slide: InkSlide | undefined): InkSlide {
  if (!slide || slide.past.length === 0) return slide ?? EMPTY;
  return { strokes: slide.past[slide.past.length - 1], past: slide.past.slice(0, -1) };
}

function isPoint(value: unknown): value is InkPoint {
  return Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number' && Number.isFinite(n));
}

function isStroke(value: unknown): value is InkStroke {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<InkStroke>;
  return (
    typeof s.id === 'string' &&
    (s.tool === 'pen' || s.tool === 'highlighter') &&
    typeof s.color === 'string' &&
    typeof s.width === 'number' &&
    Array.isArray(s.points) &&
    s.points.length > 0 &&
    s.points.every(isPoint)
  );
}

/** Ink saved by `serializeInk`; anything malformed is dropped. Undo history is not kept. */
export function parseInk(raw: string | null): Record<string, InkSlide> {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    const result: Record<string, InkSlide> = {};
    for (const [key, value] of Object.entries(data)) {
      if (!Array.isArray(value)) continue;
      const strokes = value.filter(isStroke);
      if (strokes.length > 0) result[key] = { strokes, past: [] };
    }
    return result;
  } catch {
    return {};
  }
}

export function serializeInk(ink: Record<string, InkSlide>): string {
  const data: Record<string, InkStroke[]> = {};
  for (const [key, slide] of Object.entries(ink)) {
    if (slide.strokes.length > 0) data[key] = slide.strokes;
  }
  return JSON.stringify(data);
}

/** Slides of the deck that have ink. */
export function inkedSlideCount(ink: Record<string, InkSlide>): number {
  return Object.values(ink).filter((slide) => slide.strokes.length > 0).length;
}
