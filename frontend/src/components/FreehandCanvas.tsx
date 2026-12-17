/**
 * Freehand/Whiteboard canvas editor.
 * Inspired by Excalidraw's interaction model:
 * - selectedIds (Set) is the single source of truth for selection
 * - Click = select one, Shift+Click = toggle, Drag empty = marquee
 * - Draw shape → auto-select it, switch to select tool
 * - Floating style panel appears when elements are selected
 * - HiDPI canvas rendering
 */
import React, { useRef, useState, useEffect, useLayoutEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { drawSketchy, drawStrokeElement, drawStrokeOutline, strokeOutline, PREVIEW_SEED } from "../utils/sketchRenderer";
import { exportBounds, fitExportScale } from "../utils/freehandExport";
import { fitFontSize, wrapText, type FittedText } from "../utils/textLayout";
import { INSERTED_IMAGE_SIDE, INSERTABLE_IMAGE_TYPES, ImageTooLargeError, fitWithin, isInsertableImage, prepareImage } from "../utils/imageImport";
import { cloneForPaste, parseClipboard, serializeClipboard, type FreehandClipboard } from "../utils/freehandClipboard";
import { apiErrorStatus } from "../utils/apiError";
import ConfirmModal from "./ConfirmModal";
import type {
  FreehandCanvasState,
  FreehandElement,
  FreehandElementType,
  FreehandTool,
  FreehandPoint,
  ConnectionBinding,
  SketchRoughness,
  SketchFillStyle,
  FreehandFontFamily,
  FreehandCanvasHandle,
  FreehandImageStore,
} from "../types/freehand";
import {
  DEFAULT_CANVAS_STATE,
  FREEHAND_COLORS,
  FREEHAND_STROKE_WIDTHS,
  DEFAULT_SKETCH_STYLE,
  FREEHAND_FONT_FAMILIES,
  STICKY_COLORS,
  STICKY_SIZE,
  fontStackFor,
  randomSeed,
} from "../types/freehand";

// ─── Utilities ───

function generateId(): string {
  return Math.random().toString(36).substring(2, 11);
}

function parseCanvasState(json: string): FreehandCanvasState {
  try {
    const parsed = JSON.parse(json);
    if (parsed?.version === 1 && Array.isArray(parsed.elements)) return parsed;
  } catch { /* ignore */ }
  return { ...DEFAULT_CANVAS_STATE };
}

function getAnchorPoint(el: FreehandElement, side: ConnectionBinding["anchorSide"]): FreehandPoint {
  const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
  switch (side) {
    case "top": return { x: cx, y: el.y };
    case "bottom": return { x: cx, y: el.y + el.height };
    case "left": return { x: el.x, y: cy };
    case "right": return { x: el.x + el.width, y: cy };
    default: return { x: cx, y: cy };
  }
}

function closestAnchorSide(el: FreehandElement, point: FreehandPoint): ConnectionBinding["anchorSide"] {
  const sides: ConnectionBinding["anchorSide"][] = ["top", "bottom", "left", "right"];
  let best: ConnectionBinding["anchorSide"] = "center";
  let bestDist = Infinity;
  for (const side of sides) {
    const a = getAnchorPoint(el, side);
    const d = Math.hypot(a.x - point.x, a.y - point.y);
    if (d < bestDist) { bestDist = d; best = side; }
  }
  return best;
}

/** Line height of multi-line text, on the canvas and in the inline editor alike. */
const TEXT_LINE_HEIGHT = 1.25;

/** Platform-aware shortcut label: "⌘⇧L" on Apple devices, "Ctrl+Shift+L" elsewhere. */
const IS_APPLE = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
function shortcutLabel(key: string, shift = false): string {
  return IS_APPLE ? `⌘${shift ? "⇧" : ""}${key}` : `Ctrl+${shift ? "Shift+" : ""}${key}`;
}

function hitTest(pos: FreehandPoint, el: FreehandElement): boolean {
  // For arrows/lines, test distance to the line segment (not bounding box)
  if ((el.type === "arrow" || el.type === "line") && el.points && el.points.length >= 2) {
    const threshold = Math.max(el.strokeWidth || 2, 6) + 4;
    for (let i = 0; i < el.points.length - 1; i++) {
      const a = el.points[i], b = el.points[i + 1];
      const dist = distToSegment(pos, a, b);
      if (dist <= threshold) return true;
    }
    return false;
  }
  // Rotated shapes/text: test the point in the element's own (unrotated) frame
  const p = el.rotation
    ? rotatePoint(pos, el.x + el.width / 2, el.y + el.height / 2, (-el.rotation * Math.PI) / 180)
    : pos;
  const pad = 4;
  return p.x >= el.x - pad && p.x <= el.x + el.width + pad &&
         p.y >= el.y - pad && p.y <= el.y + el.height + pad;
}

/** Distance from point to line segment. */
function distToSegment(p: FreehandPoint, a: FreehandPoint, b: FreehandPoint): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Elements arrows can bind to (they show anchors and carry a wrapped label). */
function isShape(el: FreehandElement): boolean {
  return ["rectangle", "diamond", "ellipse", "sticky"].includes(el.type);
}

/** Elements arrows can attach to: shapes, notes and images. */
function canBind(el: FreehandElement): boolean {
  return isShape(el) || el.type === "image";
}

/** Data URL of a blob (image bytes for the system clipboard). */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Bytes of a data URL (fetch() can't read data: URLs under the app's CSP). */
function dataUrlToBlob(url: string): Blob {
  const [head, body] = url.split(",", 2);
  const type = head.slice(5, head.indexOf(";"));
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Whether an element's (rotation-aware) box touches the world rectangle [x0,x1]×[y0,y1]. */
function intersectsView(el: FreehandElement, x0: number, y0: number, x1: number, y1: number): boolean {
  let minX = el.x, minY = el.y, maxX = el.x + el.width, maxY = el.y + el.height;
  if (el.rotation) {
    // A rotated box always fits in the circle around its center
    const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
    const r = Math.hypot(el.width, el.height) / 2;
    minX = cx - r; maxX = cx + r; minY = cy - r; maxY = cy + r;
  }
  const pad = (el.strokeWidth || 2) * 2;
  return maxX + pad >= x0 && minX - pad <= x1 && maxY + pad >= y0 && minY - pad <= y1;
}

// Cached offscreen context for text measurement (avoids creating a canvas per keystroke)
let measureCtx: CanvasRenderingContext2D | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (!measureCtx) {
    const c = document.createElement("canvas");
    measureCtx = c.getContext("2d");
  }
  return measureCtx;
}

function measureTextWidth(text: string, fontSize: number, fontFamily?: string): number {
  if (!text) return 0;
  const ctx = getMeasureCtx();
  if (!ctx) return text.length * fontSize * 0.6;
  ctx.font = `${fontSize}px ${fontStackFor(fontFamily)}`;
  let w = 0;
  for (const line of text.split("\n")) w = Math.max(w, ctx.measureText(line).width);
  return w;
}

/** Room left around a shape's label, and around a sticky note's text. */
const SHAPE_TEXT_PADDING = 8;
const STICKY_PADDING = 14;

/** Box a shape's label wraps in (diamonds and ellipses have less room than their bounds). */
function labelBox(el: FreehandElement): { width: number; height: number } {
  const k = el.type === "diamond" ? 0.55 : el.type === "ellipse" ? 0.72 : 1;
  const pad = el.type === "sticky" ? STICKY_PADDING : SHAPE_TEXT_PADDING;
  return { width: Math.max(10, el.width * k - pad * 2), height: Math.max(10, el.height * k - pad * 2) };
}

// Wrapped labels, reused across frames (cleared when the handwriting font arrives)
const labelCache = new Map<string, FittedText>();

/**
 * Lines and font size of a shape's label: shapes wrap their text at their
 * font size; sticky notes also shrink it until it fits the note.
 */
function labelLayout(el: FreehandElement, text = el.text || ""): FittedText {
  const box = labelBox(el);
  const key = [el.type, text, Math.round(box.width), Math.round(box.height), el.fontFamily, el.fontSize].join("|");
  const hit = labelCache.get(key);
  if (hit) return hit;
  const measure = (t: string, fs: number) => measureTextWidth(t, fs, el.fontFamily);
  const layout = el.type === "sticky"
    ? fitFontSize(text, box.width, box.height, measure, { min: 10, max: 32, lineHeight: TEXT_LINE_HEIGHT })
    : { fontSize: el.fontSize || 14, lines: wrapText(text, box.width, el.fontSize || 14, measure) };
  if (labelCache.size > 2000) labelCache.clear();
  labelCache.set(key, layout);
  return layout;
}

/** Rounded-rectangle path (ctx.roundRect is not available everywhere). */
function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Returns a copy of el shifted by (dx, dy), including its points. */
function shiftElement(el: FreehandElement, dx: number, dy: number): FreehandElement {
  if (dx === 0 && dy === 0) return el;
  return {
    ...el,
    x: el.x + dx,
    y: el.y + dy,
    points: el.points ? el.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) : undefined,
  };
}

/** Recomputes arrow/line endpoints bound to any element in movedIds (honors rotation). */
/**
 * Remove `ids` and the arrows bound to them. A LOCKED bound arrow is kept
 * (only the binding to the removed element is dropped): locking means it
 * can't be deleted, not even as a side effect.
 */
function removeWithBoundArrows(els: FreehandElement[], ids: Set<string>): FreehandElement[] {
  const out: FreehandElement[] = [];
  for (const el of els) {
    if (ids.has(el.id)) continue;
    const startGone = !!el.startBinding && ids.has(el.startBinding.elementId);
    const endGone = !!el.endBinding && ids.has(el.endBinding.elementId);
    if (!startGone && !endGone) { out.push(el); continue; }
    if (el.locked) out.push({ ...el, startBinding: startGone ? undefined : el.startBinding, endBinding: endGone ? undefined : el.endBinding });
  }
  return out;
}

function updateBoundArrows(els: FreehandElement[], movedIds: Set<string>): FreehandElement[] {
  return els.map((e) => {
    if (e.type !== "arrow" && e.type !== "line") return e;
    if (movedIds.has(e.id)) return e; // the arrow itself moved
    let changed = false;
    const pts = [...(e.points || [])];
    if (e.startBinding && movedIds.has(e.startBinding.elementId)) {
      const t = els.find((x) => x.id === e.startBinding!.elementId);
      if (t) { pts[0] = getRotatedAnchor(t, e.startBinding!.anchorSide); changed = true; }
    }
    if (e.endBinding && movedIds.has(e.endBinding.elementId)) {
      const t = els.find((x) => x.id === e.endBinding!.elementId);
      if (t) { pts[pts.length - 1] = getRotatedAnchor(t, e.endBinding!.anchorSide); changed = true; }
    }
    if (!changed) return e;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    return { ...e, points: pts, x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs) || 1, height: Math.max(...ys) - Math.min(...ys) || 1 };
  });
}

// ─── Rotation helpers ───
function rotatePoint(p: FreehandPoint, cx: number, cy: number, rad: number): FreehandPoint {
  return {
    x: cx + (p.x - cx) * Math.cos(rad) - (p.y - cy) * Math.sin(rad),
    y: cy + (p.x - cx) * Math.sin(rad) + (p.y - cy) * Math.cos(rad),
  };
}

/** Anchor point honoring the element's rotation (used for arrow bindings). */
function getRotatedAnchor(el: FreehandElement, side: ConnectionBinding["anchorSide"]): FreehandPoint {
  const pt = getAnchorPoint(el, side);
  if (!el.rotation) return pt;
  const rad = (el.rotation * Math.PI) / 180;
  return rotatePoint(pt, el.x + el.width / 2, el.y + el.height / 2, rad);
}

// ─── Connectors (Miro-style): dots just outside a selected element to pull arrows from ───
/** Distance of a connector dot from its edge, and its hit radius (world units). */
const CONNECTOR_OFFSET = 16;
const CONNECTOR_HIT = 9;
const CONNECTOR_SIDES: ConnectionBinding["anchorSide"][] = ["top", "right", "bottom", "left"];

/** Connector dot of a side, unrotated (draw it inside the element's rotated context). */
function connectorPoint(el: FreehandElement, side: ConnectionBinding["anchorSide"]): FreehandPoint {
  const a = getAnchorPoint(el, side);
  switch (side) {
    case "top": return { x: a.x, y: a.y - CONNECTOR_OFFSET };
    case "bottom": return { x: a.x, y: a.y + CONNECTOR_OFFSET };
    case "left": return { x: a.x - CONNECTOR_OFFSET, y: a.y };
    case "right": return { x: a.x + CONNECTOR_OFFSET, y: a.y };
    default: return a;
  }
}

/** The connector under `pos` (world coordinates, honoring rotation), if any. */
function connectorAt(el: FreehandElement, pos: FreehandPoint): ConnectionBinding["anchorSide"] | null {
  const rad = ((el.rotation || 0) * Math.PI) / 180;
  const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
  for (const side of CONNECTOR_SIDES) {
    const p = rad ? rotatePoint(connectorPoint(el, side), cx, cy, rad) : connectorPoint(el, side);
    if (Math.hypot(pos.x - p.x, pos.y - p.y) <= CONNECTOR_HIT) return side;
  }
  return null;
}

/** Rotation knob position above the element (unrotated), clear of the top connector. */
const ROTATION_KNOB_OFFSET = 38;

// ─── Alignment guides (Miro-style red lines) ───
export interface AlignGuide {
  axis: "v" | "h";
  pos: number; // world coordinate of the guide line
}

interface AlignResult {
  dx: number;
  dy: number;
  guides: AlignGuide[];
}

function guidesEqual(a: AlignGuide[], b: AlignGuide[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((g, i) => g.axis === b[i].axis && g.pos === b[i].pos);
}

const GUIDE_THRESHOLD = 5; // world units

/**
 * Finds alignment matches between a live bounding box and every other element.
 * Returns the correction delta (dx/dy) to apply and the guides to draw.
 */
function computeAlignGuides(bbox: { x: number; y: number; width: number; height: number }, elements: FreehandElement[], excludeIds: Set<string>): AlignResult {
  const myX = [bbox.x, bbox.x + bbox.width / 2, bbox.x + bbox.width];
  const myY = [bbox.y, bbox.y + bbox.height / 2, bbox.y + bbox.height];
  let bestDx: { d: number; ref: number } | null = null;
  let bestDy: { d: number; ref: number } | null = null;

  for (const el of elements) {
    if (excludeIds.has(el.id)) continue;
    const tx = [el.x, el.x + el.width / 2, el.x + el.width];
    const ty = [el.y, el.y + el.height / 2, el.y + el.height];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const dx = tx[j] - myX[i];
        if (Math.abs(dx) <= GUIDE_THRESHOLD && (!bestDx || Math.abs(dx) < Math.abs(bestDx.d))) bestDx = { d: dx, ref: tx[j] };
        const dy = ty[j] - myY[i];
        if (Math.abs(dy) <= GUIDE_THRESHOLD && (!bestDy || Math.abs(dy) < Math.abs(bestDy.d))) bestDy = { d: dy, ref: ty[j] };
      }
    }
  }

  const guides: AlignGuide[] = [];
  if (bestDx) {
    guides.push({ axis: "v", pos: bbox.x + bestDx.d });
  }
  if (bestDy) {
    guides.push({ axis: "h", pos: bbox.y + bestDy.d });
  }
  return { dx: bestDx?.d ?? 0, dy: bestDy?.d ?? 0, guides };
}

interface FreehandCanvasProps {
  initialState: string;
  onChange?: (state: string) => void;
  /** Receives the imperative handle (exports) once the canvas is mounted. */
  handleRef?: React.MutableRefObject<FreehandCanvasHandle | null>;
  /**
   * Zoom set by the parent (toolbar buttons, restored viewport). The canvas
   * zooms on its own while the user scrolls or pinches and reports the result
   * through `onZoomChange` once the gesture settles, so the parent page doesn't
   * re-render on every wheel event.
   */
  zoom?: number;
  /** Called when the user zoomed the canvas (Ctrl/⌘+scroll, pinch, fit). */
  onZoomChange?: (zoom: number) => void;
  /**
   * Saved pan offset (screen pixels) to start from. The pan is viewport state,
   * not content: it's reported through `onPanChange` and never written into the
   * scene JSON (sketches saved before 0.9.2 kept it there; that value is still
   * read when no `initialPan` is given).
   */
  initialPan?: FreehandPoint;
  /** Called when the user stops panning (debounced). */
  onPanChange?: (pan: FreehandPoint) => void;
  /** Where the scene's images are read from (and stored, when editing). */
  imageStore?: FreehandImageStore;
  /** "Convert to diagram" from the selection's panel or menu (the selected ids). */
  onConvertSelection?: (ids: string[]) => void;
  /** Read-only mode: hides toolbar and disables editing (pan/zoom still work). */
  readOnly?: boolean;
}

type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
type InteractionMode = "idle" | "drawing" | "dragging" | "resizing" | "marquee" | "endpoint" | "erasing" | "rotating";

/** Zoom limits of the canvas (also used by the pinch and wheel gestures). */
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 5;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Topmost element (last painted) matching `pred`, without copying the array. */
function findTopmost(els: FreehandElement[], pred: (el: FreehandElement) => boolean): FreehandElement | undefined {
  for (let i = els.length - 1; i >= 0; i--) if (pred(els[i])) return els[i];
  return undefined;
}

/** Same scene, element by element (unchanged elements keep their identity). */
function sameElements(a: FreehandElement[], b: FreehandElement[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i] && JSON.stringify(a[i]) !== JSON.stringify(b[i])) return false;
  }
  return true;
}

export default function FreehandCanvas({ initialState, onChange, handleRef, zoom: zoomProp = 1, onZoomChange, initialPan, onPanChange, imageStore, onConvertSelection, readOnly = false }: FreehandCanvasProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;

  // Undo/redo history (declared before elements so the initializer can seed it)
  const historyRef = useRef<FreehandElement[][]>([]);
  const historyIndexRef = useRef(-1);
  const skipHistoryRef = useRef(false);
  // Last JSON we emitted — used to tell our own updates apart from external content loads
  const lastEmittedRef = useRef(initialState);

  // Core state
  const [elements, setElements] = useState<FreehandElement[]>(() => {
    const els = parseCanvasState(initialState).elements;
    historyRef.current = [els];
    historyIndexRef.current = 0;
    return els;
  });
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  // Notice shown at the bottom of the canvas (image errors…), cleared after a few seconds
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const [uploadingImages, setUploadingImages] = useState(0);
  const [background] = useState("#ffffff");
  const [activeTool, setActiveTool] = useState<FreehandTool>("select");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 600 });

  // Drawing defaults (also used for style editing)
  const [strokeColor, setStrokeColor] = useState("#1e1e1e");
  const [fillColor, setFillColor] = useState("transparent");
  const [strokeWidth, setStrokeWidth] = useState(2);
  // Colour of the next sticky note (the last one picked)
  const [stickyColor, setStickyColor] = useState(STICKY_COLORS[0]);

  // Interaction state (using refs to avoid stale closures in handlers)
  const [mode, setMode] = useState<InteractionMode>("idle");
  const modeRef = useRef<InteractionMode>("idle");
  modeRef.current = mode;
  const [drawStart, setDrawStart] = useState<FreehandPoint | null>(null);
  const [drawCurrent, setDrawCurrent] = useState<FreehandPoint | null>(null);
  const [freehandPoints, setFreehandPoints] = useState<FreehandPoint[]>([]);
  // Pen/stylus pressure from pointer events (undefined for mouse), read when a freehand point is added
  const penPressureRef = useRef<number | undefined>(undefined);
  const [dragOffset, setDragOffset] = useState<FreehandPoint>({ x: 0, y: 0 });
  const [resizeHandle, setResizeHandle] = useState<ResizeHandle | null>(null);
  const [resizeOrigin, setResizeOrigin] = useState<{ x: number; y: number; elX: number; elY: number; elW: number; elH: number; elPoints?: FreehandPoint[] } | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // Endpoint dragging for arrows/lines (0 = start, 1 = end)
  const [draggingEndpointIdx, setDraggingEndpointIdx] = useState<number | null>(null);
  // Inline text editing
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  // Hovered anchor for arrow drawing
  const [hoveredAnchor, setHoveredAnchor] = useState<{ elementId: string; side: ConnectionBinding["anchorSide"] } | null>(null);
  // Hovered element in select mode (visual feedback)
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  // Connector of the selected element under the pointer, and the one an arrow is being pulled from
  const [hoveredConnector, setHoveredConnector] = useState<ConnectionBinding["anchorSide"] | null>(null);
  const connectorDragRef = useRef<{ elementId: string; side: ConnectionBinding["anchorSide"]; from: FreehandPoint } | null>(null);
  // Active alignment guides (Miro red lines)
  const [guides, setGuides] = useState<AlignGuide[]>([]);
  // Rotation drag origin
  const rotationStartRef = useRef<{ cx: number; cy: number; angle: number; rotation: number } | null>(null);
  // Space key for temporary panning
  const spaceDownRef = useRef(false);
  // Whether the pointer is over the drawing area (Space pans only there)
  const pointerOverCanvasRef = useRef(false);
  // Inline text editing originals (for cancel/revert)
  const editingOriginalRef = useRef("");
  const editingIsNewRef = useRef(false);
  // Eraser drag state
  const erasingElementsRef = useRef<FreehandElement[]>([]);
  const erasingDidEraseRef = useRef(false);
  // Whether the arrow endpoint being dragged actually moved (a plain click changes nothing)
  const endpointMovedRef = useRef(false);
  // Alignment-guide drag origin: bbox captured on first move so snapping uses
  // the accumulated pointer delta (per-event deltas stick the selection to a guide)
  const dragBBoxRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);

  // Clipboard & cursor tracking for copy/paste
  const clipboardRef = useRef<FreehandElement[]>([]);
  const mousePosRef = useRef<FreehandPoint>({ x: 100, y: 100 });

  // Infinite canvas: viewport pan offset
  // Start from the persisted pan: the reset effect below skips the first mount
  // (initialState === lastEmittedRef), so it can't restore it there.
  // Sketches saved before 0.9.2 carry their pan in the scene JSON: used only
  // when the parent has no saved pan, and then reported so it gets saved there.
  const legacyPanRef = useRef<FreehandPoint | null>(null);
  const [panOffset, setPanOffset] = useState<FreehandPoint>(() => {
    if (initialPan && (initialPan.x !== 0 || initialPan.y !== 0)) return initialPan;
    const viewport = parseCanvasState(initialState).viewport;
    const legacy = { x: viewport?.scrollX ?? 0, y: viewport?.scrollY ?? 0 };
    if (legacy.x !== 0 || legacy.y !== 0) legacyPanRef.current = legacy;
    return legacy;
  });
  // Live values for callbacks that must stay stable (wheel, pinch)
  const panOffsetRef = useRef(panOffset);
  panOffsetRef.current = panOffset;
  // Local zoom: wheel/pinch update it directly (pan and zoom in the same
  // render, anchored at the pointer) and report it to the parent afterwards.
  const [zoom, setZoom] = useState(() => clampZoom(zoomProp));
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const reportedZoomRef = useRef(zoomProp);
  const zoomReportTimeoutRef = useRef<number | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState<FreehandPoint>({ x: 0, y: 0 });

  // Context menu
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  // ─── Images: decoded once per file, repainted when they arrive ───
  type ImageEntry = { status: "loading" | "ready" | "error"; bitmap?: ImageBitmap; blob?: Blob; promise: Promise<void> };
  const imagesRef = useRef(new Map<string, ImageEntry>());
  const [imageVersion, setImageVersion] = useState(0);
  const imageStoreRef = useRef(imageStore);
  imageStoreRef.current = imageStore;
  const decodeImage = useCallback((fileId: string, source: Promise<Blob>): Promise<void> => {
    const cache = imagesRef.current;
    // Assigned right below; the async body only reads it after its first await
    let promise: Promise<void> = Promise.resolve();
    promise = (async () => {
      try {
        const blob = await source;
        const bitmap = await createImageBitmap(blob);
        cache.set(fileId, { status: "ready", bitmap, blob, promise });
      } catch {
        cache.set(fileId, { status: "error", promise });
      }
      setImageVersion((v) => v + 1);
    })();
    cache.set(fileId, { status: "loading", promise });
    return promise;
  }, []);
  const ensureImage = useCallback((fileId: string): Promise<void> => {
    const hit = imagesRef.current.get(fileId);
    if (hit) return hit.promise;
    const store = imageStoreRef.current;
    return decodeImage(fileId, store ? store.load(fileId) : Promise.reject(new Error("no_image_store")));
  }, [decodeImage]);
  // Load every image of the scene (also the ones out of view, so exports have them)
  useEffect(() => {
    for (const el of elements) if (el.type === "image" && el.fileId) void ensureImage(el.fileId);
  }, [elements, ensureImage]);
  // Release the decoded images with the canvas
  useEffect(() => {
    const cache = imagesRef.current;
    return () => { for (const entry of cache.values()) entry.bitmap?.close(); cache.clear(); };
  }, []);

  // ─── Undo/redo history ───
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const pushHistory = useCallback((els: FreehandElement[], coalesceKey?: string) => {
    // Nothing changed (a click without moving, a no-op nudge): no new undo step
    const top = historyRef.current[historyIndexRef.current];
    if (top && sameElements(top, els)) return;
    // Continuous edits (a slider being dragged) replace their own last step
    const now = Date.now();
    const last = lastCoalesceRef.current;
    const coalesce = !!coalesceKey && !!last && last.key === coalesceKey && now - last.at < 1000
      && historyIndexRef.current === historyRef.current.length - 1 && historyIndexRef.current > 0;
    lastCoalesceRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
    if (coalesce) historyIndexRef.current -= 1;
    historyRef.current = historyRef.current.slice(0, historyIndexRef.current + 1);
    // Elements are never mutated in place (every edit creates new objects), so
    // a step shares the unchanged ones with its neighbours instead of copying them.
    historyRef.current.push([...els]);
    if (historyRef.current.length > 100) historyRef.current.shift();
    historyIndexRef.current = historyRef.current.length - 1;
  }, []);

  // ─── Emit changes ───
  const emit = useCallback((els: FreehandElement[], coalesceKey?: string) => {
    // The viewport is saved apart from the content (see `onPanChange`/`onZoomChange`):
    // panning or zooming is not an edit and must not re-save the whole scene.
    const json = JSON.stringify({ version: 1, elements: els, viewport: DEFAULT_CANVAS_STATE.viewport, background });
    lastEmittedRef.current = json;
    onChange?.(json);
    if (!skipHistoryRef.current) pushHistory(els, coalesceKey);
  }, [onChange, background, pushHistory]);

  const undo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    const els = historyRef.current[historyIndexRef.current];
    skipHistoryRef.current = true;
    setElements(els);
    emit(els);
    skipHistoryRef.current = false;
    setSelectedIds(new Set());
  }, [emit]);

  const redo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    const els = historyRef.current[historyIndexRef.current];
    skipHistoryRef.current = true;
    setElements(els);
    emit(els);
    skipHistoryRef.current = false;
    setSelectedIds(new Set());
  }, [emit]);

  const canUndo = historyIndexRef.current > 0;
  const canRedo = historyIndexRef.current >= 0 && historyIndexRef.current < historyRef.current.length - 1;

  // ─── External content changes (e.g. switching diagrams) reset the canvas ───
  useEffect(() => {
    if (initialState === lastEmittedRef.current) return;
    lastEmittedRef.current = initialState;
    const state = parseCanvasState(initialState);
    setElements(state.elements);
    // A sketch saved before 0.9.2 brings its pan in the JSON; otherwise the
    // current view stays (switching diagrams remounts the canvas anyway).
    if (state.viewport?.scrollX || state.viewport?.scrollY) {
      setPanOffset({ x: state.viewport.scrollX ?? 0, y: state.viewport.scrollY ?? 0 });
    }
    setSelectedIds(new Set());
    setEditingId(null);
    setEditingText("");
    setMode("idle");
    setHoveredId(null);
    historyRef.current = [state.elements];
    historyIndexRef.current = 0;
  }, [initialState]);

  // ─── Sync toolbar to first selected element ───
  useEffect(() => {
    if (selectedIds.size === 0) return;
    const first = elements.find((e) => selectedIds.has(e.id));
    // Notes (paper colour) and images (no stroke) have no style to carry over to the next shape
    if (first && first.type !== "sticky" && first.type !== "image") {
      setStrokeColor(first.strokeColor);
      setFillColor(first.fillColor);
      setStrokeWidth(first.strokeWidth);
    }
  }, [selectedIds, elements]);

  // ─── Resize canvas ───
  useEffect(() => {
    const c = containerRef.current;
    if (!c) return;
    const obs = new ResizeObserver((entries) => {
      for (const e of entries) {
        const { width, height } = e.contentRect;
        if (width > 0 && height > 0) setCanvasSize({ width: Math.floor(width), height: Math.floor(height) });
      }
    });
    obs.observe(c);
    return () => obs.disconnect();
  }, []);

  // ─── Read-only: auto-fit content into view once the canvas is sized ───
  const didFitRef = useRef(false);
  useEffect(() => {
    if (!readOnly || didFitRef.current) return;
    if (elements.length === 0) return;
    if (canvasSize.width <= 0 || canvasSize.height <= 0) return;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const el of elements) {
      minX = Math.min(minX, el.x);
      minY = Math.min(minY, el.y);
      maxX = Math.max(maxX, el.x + el.width);
      maxY = Math.max(maxY, el.y + el.height);
    }
    const contentW = maxX - minX;
    const contentH = maxY - minY;
    if (contentW <= 0 || contentH <= 0) return;

    const padding = 60;
    const scale = Math.min(
      (canvasSize.width - padding) / contentW,
      (canvasSize.height - padding) / contentH,
      1.5,
    );
    const fitZoom = Math.max(0.2, Math.min(scale, 1.5));
    const offsetX = (canvasSize.width - contentW * fitZoom) / 2 - minX * fitZoom;
    const offsetY = (canvasSize.height - contentH * fitZoom) / 2 - minY * fitZoom;

    didFitRef.current = true;
    setPanOffset({ x: offsetX, y: offsetY });
    setZoom(fitZoom);
    reportedZoomRef.current = fitZoom;
    onZoomChange?.(fitZoom);
  }, [readOnly, elements, canvasSize, onZoomChange]);

  // Selected and not locked: the only elements any edit may touch.
  const isEditable = useCallback((el: FreehandElement) => selectedIds.has(el.id) && !el.locked, [selectedIds]);

  // ─── Style editing: update all selected (unlocked) elements ───
  const updateStyle = useCallback((prop: keyof Pick<FreehandElement, "strokeColor" | "fillColor" | "strokeWidth" | "roughness" | "fillStyle" | "fontFamily">, value: string | number | undefined) => {
    if (selectedIds.size === 0) return;
    const updated = elements.map((el) => {
      if (!isEditable(el)) return el;
      // Sticky notes are always flat paper: no hand-drawn style
      if (el.type === "sticky" && (prop === "roughness" || prop === "fillStyle" || prop === "strokeWidth")) return el;
      const next = { ...el, [prop]: value };
      // Switching to a sketchy style needs a stable seed; "clean" drops the sketch attributes.
      if (prop === "roughness") {
        if (value === undefined) { delete next.roughness; delete next.fillStyle; }
        else if (next.seed === undefined) next.seed = randomSeed();
      }
      return next;
    });
    setElements(updated);
    emit(updated);
  }, [selectedIds, elements, emit, isEditable]);
  const onSketchStyle = (r: SketchRoughness | undefined) => updateStyle("roughness", r);
  const onFillStyle = (f: SketchFillStyle) => updateStyle("fillStyle", f);
  const onFontFamily = (f: FreehandFontFamily) => updateStyle("fontFamily", f);

  const onStrokeColor = (c: string) => { setStrokeColor(c); updateStyle("strokeColor", c); };
  const onFillColor = (c: string) => { setFillColor(c); updateStyle("fillColor", c); };
  const onStrokeWidth = (w: number) => { setStrokeWidth(w); updateStyle("strokeWidth", w); };

  // ─── Move elements + update connected arrows ───
  const moveElements = useCallback((ids: Set<string>, dx: number, dy: number): FreehandElement[] => {
    const movable = new Set([...ids].filter((id) => !elements.find((el) => el.id === id)?.locked));
    const moved = elements.map((e) => {
      if (!movable.has(e.id)) return e;
      const m = { ...e, x: e.x + dx, y: e.y + dy };
      // Always move points for elements that have them
      if (e.points) {
        m.points = e.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
      }
      // If dragging a connected arrow directly, detach it
      if ((e.type === "arrow" || e.type === "line") && (e.startBinding || e.endBinding)) {
        m.startBinding = undefined;
        m.endBinding = undefined;
      }
      return m;
    });
    // Update arrows connected to moved elements (endpoints follow rotated anchors)
    return updateBoundArrows(moved, movable);
  }, [elements]);

  // ─── Resize handle detection ───
  const HANDLE_SIZE = 7;
  const getHandle = (pos: FreehandPoint, el: FreehandElement): ResizeHandle | null => {
    const hs = HANDLE_SIZE;
    const pts: [ResizeHandle, number, number][] = [
      ["nw", el.x, el.y], ["n", el.x + el.width / 2, el.y], ["ne", el.x + el.width, el.y],
      ["w", el.x, el.y + el.height / 2], ["e", el.x + el.width, el.y + el.height / 2],
      ["sw", el.x, el.y + el.height], ["s", el.x + el.width / 2, el.y + el.height], ["se", el.x + el.width, el.y + el.height],
    ];
    for (const [id, hx, hy] of pts) {
      if (Math.abs(pos.x - hx) <= hs && Math.abs(pos.y - hy) <= hs) return id;
    }
    return null;
  };

  const resizeCursor: Record<ResizeHandle, string> = { nw: "nwse-resize", n: "ns-resize", ne: "nesw-resize", e: "ew-resize", se: "nwse-resize", s: "ns-resize", sw: "nesw-resize", w: "ew-resize" };

  // ─── Draw canvas ───
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvasSize.width, canvasSize.height);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);

    // Apply pan offset for world-space rendering
    ctx.save();
    ctx.translate(panOffset.x, panOffset.y);
    ctx.scale(zoom, zoom);

    // Visible world rectangle (with a margin for strokes, arrowheads and labels):
    // elements entirely outside it are skipped, selected ones always drawn.
    const margin = 40 / zoom + 24;
    const vx0 = -panOffset.x / zoom - margin, vy0 = -panOffset.y / zoom - margin;
    const vx1 = (canvasSize.width - panOffset.x) / zoom + margin, vy1 = (canvasSize.height - panOffset.y) / zoom + margin;

    // Draw elements
    for (const el of elements) {
      if (!selectedIds.has(el.id) && !intersectsView(el, vx0, vy0, vx1, vy1)) continue;
      ctx.save();
      ctx.globalAlpha = el.opacity ?? 1;
      ctx.strokeStyle = el.strokeColor || "#1e1e1e";
      ctx.fillStyle = el.fillColor || "transparent";
      ctx.lineWidth = el.strokeWidth || 2;
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      // Rotation transform: renders the element and its selection UI rotated
      if (el.rotation) {
        const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
        ctx.translate(cx, cy);
        ctx.rotate((el.rotation * Math.PI) / 180);
        ctx.translate(-cx, -cy);
      }
      renderElement(ctx, el);

      // Selection UI
      if (selectedIds.has(el.id) && el.locked) {
        // Locked: outline only, no handles (it can't be moved/resized), plus a padlock
        ctx.setLineDash([3, 3]); ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 1.5;
        ctx.strokeRect(el.x - 3, el.y - 3, el.width + 6, el.height + 6);
        ctx.setLineDash([]);
        const lx = el.x + el.width + 6, ly = el.y - 14;
        ctx.fillStyle = "#9ca3af"; ctx.fillRect(lx, ly + 4, 8, 6);
        ctx.beginPath(); ctx.arc(lx + 4, ly + 4, 2.5, Math.PI, 0); ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 1.5; ctx.stroke();
      } else if (selectedIds.has(el.id)) {
        const isArrowOrLine = el.type === "arrow" || el.type === "line";

        if (isArrowOrLine) {
          // For arrows/lines: show only endpoint handles (circles)
          const pts = el.points || [{ x: el.x, y: el.y }, { x: el.x + el.width, y: el.y + el.height }];
          for (const pt of [pts[0], pts[pts.length - 1]]) {
            ctx.beginPath(); ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
            ctx.fillStyle = "#ffffff"; ctx.fill();
            ctx.strokeStyle = "#7c3aed"; ctx.lineWidth = 2; ctx.stroke();
          }
        } else {
          // For shapes: bounding box + resize handles
          ctx.setLineDash([5, 5]); ctx.strokeStyle = "#7c3aed"; ctx.lineWidth = 1.5;
          ctx.strokeRect(el.x - 3, el.y - 3, el.width + 6, el.height + 6);
          ctx.setLineDash([]);
          // Resize handles (only single-select, not for rotated elements)
          if (selectedIds.size === 1 && !el.rotation) {
            const hpts: [number, number][] = [
              [el.x, el.y], [el.x + el.width / 2, el.y], [el.x + el.width, el.y],
              [el.x, el.y + el.height / 2], [el.x + el.width, el.y + el.height / 2],
              [el.x, el.y + el.height], [el.x + el.width / 2, el.y + el.height], [el.x + el.width, el.y + el.height],
            ];
            for (const [hx, hy] of hpts) {
              ctx.fillStyle = "#fff"; ctx.fillRect(hx - 4, hy - 4, 8, 8);
              ctx.strokeStyle = "#7c3aed"; ctx.lineWidth = 1.5; ctx.strokeRect(hx - 4, hy - 4, 8, 8);
            }
          }
          // Rotation handle (single-select, shapes & text)
          if (selectedIds.size === 1 && (canBind(el) || el.type === "text")) {
            const cx = el.x + el.width / 2;
            const knobY = el.y - ROTATION_KNOB_OFFSET;
            // Stem from above the top connector up to the knob
            ctx.beginPath(); ctx.moveTo(cx, el.y - CONNECTOR_OFFSET - 8); ctx.lineTo(cx, knobY + 4);
            ctx.strokeStyle = "#7c3aed"; ctx.lineWidth = 1.5; ctx.stroke();
            ctx.beginPath(); ctx.arc(cx, knobY, 4, 0, Math.PI * 2);
            ctx.fillStyle = "#fff"; ctx.fill();
            ctx.strokeStyle = "#7c3aed"; ctx.lineWidth = 1.5; ctx.stroke();
          }
          // Connectors: drag one to pull an arrow to another element (Miro-style)
          if (selectedIds.size === 1 && canBind(el)) {
            for (const side of CONNECTOR_SIDES) {
              // Drawn inside the rotated context: use unrotated geometry (the transform rotates it)
              const pt = connectorPoint(el, side);
              const hot = hoveredConnector === side;
              ctx.beginPath(); ctx.arc(pt.x, pt.y, hot ? 7 : 5, 0, Math.PI * 2);
              ctx.fillStyle = hot ? "#7c3aed" : "#fff"; ctx.fill();
              ctx.strokeStyle = "#7c3aed"; ctx.lineWidth = 1.5; ctx.stroke();
            }
          }
        }
      }
      ctx.restore();
    }

    // Hover highlight (select mode)
    if (hoveredId && !selectedIds.has(hoveredId) && mode === "idle") {
      const hel = elements.find((el) => el.id === hoveredId);
      if (hel) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = "rgba(124,58,237,0.5)";
        ctx.lineWidth = 1;
        if (hel.rotation) {
          // Outline follows the element's rotation
          const hcx = hel.x + hel.width / 2, hcy = hel.y + hel.height / 2;
          ctx.translate(hcx, hcy); ctx.rotate((hel.rotation * Math.PI) / 180); ctx.translate(-hcx, -hcy);
        }
        ctx.strokeRect(hel.x - 3, hel.y - 3, hel.width + 6, hel.height + 6);
        ctx.restore();
      }
    }

    // Alignment guides (Miro-style red lines)
    if (guides.length > 0) {
      const gx0 = -panOffset.x / zoom;
      const gy0 = -panOffset.y / zoom;
      const gx1 = (canvasSize.width - panOffset.x) / zoom;
      const gy1 = (canvasSize.height - panOffset.y) / zoom;
      ctx.save();
      ctx.strokeStyle = "#e03131";
      ctx.lineWidth = 1 / zoom;
      ctx.setLineDash([4 / zoom, 4 / zoom]);
      for (const g of guides) {
        ctx.beginPath();
        if (g.axis === "v") { ctx.moveTo(g.pos, gy0); ctx.lineTo(g.pos, gy1); }
        else { ctx.moveTo(gx0, g.pos); ctx.lineTo(gx1, g.pos); }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Hovered anchor
    if (hoveredAnchor) {
      const tel = elements.find((e) => e.id === hoveredAnchor.elementId);
      if (tel) {
        const pt = getAnchorPoint(tel, hoveredAnchor.side);
        ctx.save(); ctx.beginPath(); ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(124,58,237,0.25)"; ctx.fill();
        ctx.strokeStyle = "#7c3aed"; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
      }
    }

    // Marquee
    if (marqueeRect) {
      ctx.save();
      ctx.fillStyle = "rgba(124,58,237,0.06)"; ctx.fillRect(marqueeRect.x, marqueeRect.y, marqueeRect.w, marqueeRect.h);
      ctx.strokeStyle = "#7c3aed"; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
      ctx.strokeRect(marqueeRect.x, marqueeRect.y, marqueeRect.w, marqueeRect.h);
      ctx.restore();
    }

    // Drawing preview (sketchy, like the element that will be created)
    if (mode === "drawing" && drawStart && drawCurrent && activeTool === "sticky") {
      const x = Math.min(drawStart.x, drawCurrent.x), y = Math.min(drawStart.y, drawCurrent.y);
      const w = Math.abs(drawCurrent.x - drawStart.x), h = Math.abs(drawCurrent.y - drawStart.y);
      if (w > 1 || h > 1) {
        ctx.save(); ctx.globalAlpha = 0.7; ctx.fillStyle = stickyColor; ctx.fillRect(x, y, w, h); ctx.restore();
      }
    } else if (mode === "drawing" && drawStart && drawCurrent && activeTool !== "freehand") {
      const x = Math.min(drawStart.x, drawCurrent.x), y = Math.min(drawStart.y, drawCurrent.y);
      const w = Math.abs(drawCurrent.x - drawStart.x), h = Math.abs(drawCurrent.y - drawStart.y);
      if (w > 1 || h > 1) {
        const isLine = activeTool === "arrow" || activeTool === "line";
        const preview: FreehandElement = {
          id: "__preview__", type: activeTool as FreehandElement["type"], x, y, width: Math.max(w, 1), height: Math.max(h, 1),
          strokeColor, fillColor: isLine ? "transparent" : fillColor, strokeWidth, opacity: 1,
          ...DEFAULT_SKETCH_STYLE, seed: PREVIEW_SEED,
          ...(isLine ? { points: [drawStart, drawCurrent], endArrowhead: activeTool === "arrow" } : {}),
        };
        ctx.save(); ctx.globalAlpha = 0.9; drawSketchy(ctx, preview); ctx.restore();
      }
    }
    // Freehand preview (same smoothed outline as the committed stroke)
    if (mode === "drawing" && activeTool === "freehand" && freehandPoints.length > 1) {
      drawStrokeOutline(ctx, strokeOutline(freehandPoints, strokeWidth), strokeColor);
    }

    // Restore pan transform
    ctx.restore();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- renderElement is redeclared every render but only reads editingId, which is listed
  }, [elements, selectedIds, canvasSize, dpr, background, hoveredAnchor, marqueeRect, mode, drawStart, drawCurrent, activeTool, strokeColor, fillColor, strokeWidth, freehandPoints, editingId, panOffset, zoom, hoveredId, guides, stickyColor, imageVersion, hoveredConnector]);

  // Paint at most once per animation frame: several state updates between two
  // frames (pointer events arrive faster than the display refreshes) cost one paint.
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const frameRef = useRef<number | null>(null);
  useEffect(() => {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      drawRef.current();
    });
  }, [draw]);
  // Resizing the canvas clears it: repaint right away instead of a frame later
  useLayoutEffect(() => { drawRef.current(); }, [canvasSize, dpr]);
  useEffect(() => () => {
    // Reset the ref too: StrictMode re-runs effects, and a stale id would block every later paint
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
  }, []);

  const fitRef = useRef<() => void>(() => {});

  // ─── PNG export (used by the editor's export dialog) ───
  const exportPng = useCallback(async ({ scale, transparent, ids, maxSide }: Parameters<FreehandCanvasHandle["exportPng"]>[0]): Promise<Blob | null> => {
    // A selection is exported alone, framed on itself
    const only = ids && ids.length > 0 ? new Set(ids) : null;
    const scene = only ? elements.filter((el) => only.has(el.id)) : elements;
    // Bounds include rotated corners, strokes and labels; the scale is reduced
    // when the content is too large for a canvas the browser can allocate.
    const bounds = exportBounds(scene);
    if (!bounds) return null;
    await Promise.all(scene.filter((el) => el.type === "image" && el.fileId).map((el) => ensureImage(el.fileId!)));
    const { minX, minY, width, height } = bounds;
    let pixelScale = fitExportScale(width, height, scale);
    if (maxSide) pixelScale = Math.min(pixelScale, maxSide / Math.max(width, height));
    const off = document.createElement("canvas");
    off.width = Math.max(1, Math.floor(width * pixelScale)); off.height = Math.max(1, Math.floor(height * pixelScale));
    const ctx = off.getContext("2d");
    if (!ctx) return null;
    if (!transparent) { ctx.fillStyle = background; ctx.fillRect(0, 0, off.width, off.height); }
    ctx.scale(pixelScale, pixelScale); ctx.translate(-minX, -minY);
    for (const el of scene) {
      ctx.save();
      ctx.globalAlpha = el.opacity ?? 1;
      ctx.strokeStyle = el.strokeColor || "#1e1e1e"; ctx.fillStyle = el.fillColor || "transparent";
      ctx.lineWidth = el.strokeWidth || 2; ctx.lineJoin = "round"; ctx.lineCap = "round";
      if (el.rotation) { const cx = el.x + el.width / 2, cy = el.y + el.height / 2; ctx.translate(cx, cy); ctx.rotate((el.rotation * Math.PI) / 180); ctx.translate(-cx, -cy); }
      renderElement(ctx, el);
      ctx.restore();
    }
    return new Promise((resolve) => off.toBlob(resolve, "image/png"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elements, background, ensureImage]);
  useEffect(() => {
    if (!handleRef) return;
    handleRef.current = {
      exportPng,
      fitToContent: () => fitRef.current(),
      getElements: () => elementsRef.current,
      getSelectedIds: () => [...selectedIdsRef.current],
    };
    return () => { handleRef.current = null; };
  }, [handleRef, exportPng]);

  function renderElement(ctx: CanvasRenderingContext2D, el: FreehandElement) {
    // Hand-drawn elements (0.8.0+): roughjs for shapes/lines, perfect-freehand for strokes.
    // Elements without `roughness` keep the clean rendering below.
    const sketchy = el.roughness !== undefined && el.type !== "text" && el.type !== "sticky" && el.type !== "image";
    if (sketchy && el.type === "freehand") {
      drawStrokeElement(ctx, el);
    } else if (sketchy) {
      drawSketchy(ctx, el);
    }
    switch (sketchy ? "__sketched__" : el.type) {
      case "rectangle":
        if (el.borderRadius) {
          if (el.fillColor && el.fillColor !== "transparent") { roundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius); ctx.fill(); }
          roundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius); ctx.stroke();
        } else {
          if (el.fillColor && el.fillColor !== "transparent") ctx.fillRect(el.x, el.y, el.width, el.height);
          ctx.strokeRect(el.x, el.y, el.width, el.height);
        }
        break;
      case "diamond": {
        const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
        ctx.beginPath(); ctx.moveTo(cx, el.y); ctx.lineTo(el.x + el.width, cy); ctx.lineTo(cx, el.y + el.height); ctx.lineTo(el.x, cy); ctx.closePath();
        if (el.fillColor && el.fillColor !== "transparent") ctx.fill(); ctx.stroke(); break;
      }
      case "ellipse": {
        ctx.beginPath(); ctx.ellipse(el.x + el.width / 2, el.y + el.height / 2, el.width / 2, el.height / 2, 0, 0, Math.PI * 2);
        if (el.fillColor && el.fillColor !== "transparent") ctx.fill(); ctx.stroke(); break;
      }
      case "arrow": case "line": {
        const pts = el.points || [{ x: el.x, y: el.y }, { x: el.x + el.width, y: el.y + el.height }];
        if (pts.length < 2) break;
        ctx.save();
        if (el.dashed) ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
        const drawHead = (tip: FreehandPoint, tail: FreehandPoint) => {
          const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x);
          ctx.beginPath();
          ctx.moveTo(tip.x, tip.y); ctx.lineTo(tip.x - 12 * Math.cos(angle - Math.PI / 6), tip.y - 12 * Math.sin(angle - Math.PI / 6));
          ctx.moveTo(tip.x, tip.y); ctx.lineTo(tip.x - 12 * Math.cos(angle + Math.PI / 6), tip.y - 12 * Math.sin(angle + Math.PI / 6));
          ctx.stroke();
        };
        const showStart = !!el.startArrowhead;
        const showEnd = el.type === "arrow" ? el.endArrowhead !== false : !!el.endArrowhead;
        if (showEnd) drawHead(pts[pts.length - 1], pts[pts.length - 2]);
        if (showStart) drawHead(pts[0], pts[1]);
        ctx.restore();
        break;
      }
      case "text": {
        if (el.id === editingId) break; // Don't render text while editing
        ctx.font = `${el.fontSize || 16}px ${fontStackFor(el.fontFamily)}`;
        ctx.fillStyle = el.strokeColor || "#1e1e1e"; ctx.textBaseline = "top";
        (el.text || "").split("\n").forEach((line, i) => ctx.fillText(line, el.x, el.y + i * (el.fontSize || 16) * TEXT_LINE_HEIGHT));
        break;
      }
      case "sticky": {
        // Flat paper square with a soft shadow (shadows ignore the transform: scale them by hand)
        const m = ctx.getTransform();
        const scale = Math.hypot(m.a, m.b) || 1;
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
        ctx.shadowBlur = 10 * scale;
        ctx.shadowOffsetY = 3 * scale;
        ctx.fillStyle = el.fillColor && el.fillColor !== "transparent" ? el.fillColor : STICKY_COLORS[0];
        ctx.fillRect(el.x, el.y, el.width, el.height);
        ctx.restore();
        break;
      }
      case "image": {
        const entry = el.fileId ? imagesRef.current.get(el.fileId) : undefined;
        if (entry?.bitmap) {
          ctx.drawImage(entry.bitmap, el.x, el.y, el.width, el.height);
        } else {
          // Placeholder while it loads, or when the file can't be read
          ctx.save();
          ctx.fillStyle = "#f3f4f6"; ctx.fillRect(el.x, el.y, el.width, el.height);
          ctx.strokeStyle = "#d1d5db"; ctx.lineWidth = 1; ctx.setLineDash([6, 4]);
          ctx.strokeRect(el.x, el.y, el.width, el.height);
          if (entry?.status === "error") {
            ctx.fillStyle = "#6b7280"; ctx.font = "14px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
            ctx.fillText(t("freehand.imageMissing"), el.x + el.width / 2, el.y + el.height / 2, Math.max(10, el.width - 16));
          }
          ctx.restore();
        }
        break;
      }
      case "freehand": {
        const pts = el.points || []; if (pts.length < 2) break;
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke(); break;
      }
    }
    // Draw centered text for shapes that have it (not for "text" type — that renders its own)
    // Skip rendering text if this element is currently being edited (to avoid duplication)
    if (el.type !== "text" && el.text && el.id !== editingId) {
      ctx.save();
      // Shapes and notes wrap their label inside their box; arrow labels keep their lines
      const layout = isShape(el) ? labelLayout(el) : { fontSize: el.fontSize || 14, lines: el.text.split("\n") };
      const fs = layout.fontSize;
      ctx.font = `${fs}px ${fontStackFor(el.fontFamily)}`;
      ctx.fillStyle = el.strokeColor || "#1e1e1e";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const shapeLines = layout.lines;
      const lineHeight = fs * TEXT_LINE_HEIGHT;
      const startY = el.y + el.height / 2 - ((shapeLines.length - 1) * lineHeight) / 2;
      shapeLines.forEach((line, i) => ctx.fillText(line, el.x + el.width / 2, startY + i * lineHeight));
      ctx.restore();
    }
  }

  // ─── Mouse position (screen → world with pan + zoom) ───
  const toWorld = (clientX: number, clientY: number): FreehandPoint => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (clientX - rect.left - panOffset.x) / zoom, y: (clientY - rect.top - panOffset.y) / zoom };
  };
  const getPos = (e: React.MouseEvent): FreehandPoint => toWorld(e.clientX, e.clientY);
  // Screen position (without pan/zoom, for context menu positioning)
  const getScreenPos = (e: React.MouseEvent): FreehandPoint => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return rect ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : { x: 0, y: 0 };
  };

  // ─── Eraser: remove the element under the cursor (used on click and while dragging) ───
  const eraseAt = (pos: FreehandPoint) => {
    const current = erasingElementsRef.current;
    const hit = [...current].reverse().find((el) => !el.locked && hitTest(pos, el));
    if (!hit) return;
    erasingDidEraseRef.current = true;
    const next = removeWithBoundArrows(current, new Set([hit.id]));
    erasingElementsRef.current = next;
    setElements(next);
    setSelectedIds((prev) => { const s = new Set(prev); s.delete(hit.id); return s; });
  };

  // ─── Union bounding box of the current selection (world coords) ───
  const getSelectionBBox = (): { x: number; y: number; width: number; height: number } | null => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const el of elements) {
      if (!selectedIds.has(el.id)) continue;
      minX = Math.min(minX, el.x); minY = Math.min(minY, el.y);
      maxX = Math.max(maxX, el.x + el.width); maxY = Math.max(maxY, el.y + el.height);
    }
    if (minX === Infinity) return null;
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  };

  // ─── Pointer Down ───
  const handlePointerDown = (e: React.PointerEvent) => {
    // Close context menu on any click
    if (contextMenu) setContextMenu(null);

    // In read-only mode, left-click also pans (view-only)
    if (readOnly) {
      setIsPanning(true);
      setPanStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
      return;
    }

    // Middle-click, Space+drag, or hand tool pans the canvas
    if (e.button === 1 || spaceDownRef.current || activeTool === "hand") {
      e.preventDefault();
      setIsPanning(true);
      setPanStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
      return;
    }

    const pos = getPos(e);
    setHoveredId(null);
    setGuides([]);

    if (activeTool === "select") {
      // 1) Check endpoint handles on selected arrow/line
      if (selectedIds.size === 1) {
        const selEl = elements.find((el) => selectedIds.has(el.id));
        if (selEl && !selEl.locked && (selEl.type === "arrow" || selEl.type === "line")) {
          const pts = selEl.points || [{ x: selEl.x, y: selEl.y }, { x: selEl.x + selEl.width, y: selEl.y + selEl.height }];
          // Check start point
          if (Math.hypot(pos.x - pts[0].x, pos.y - pts[0].y) <= 8) {
            // The binding is dropped on the first real move, not here (a click keeps it)
            setMode("endpoint"); setDraggingEndpointIdx(0); endpointMovedRef.current = false;
            return;
          }
          // Check end point
          if (Math.hypot(pos.x - pts[pts.length - 1].x, pos.y - pts[pts.length - 1].y) <= 8) {
            setMode("endpoint"); setDraggingEndpointIdx(pts.length - 1); endpointMovedRef.current = false;
            return;
          }
        }
        // 2) Connector: pull a new arrow out of the selected element
        if (selEl && !selEl.locked && canBind(selEl)) {
          const side = connectorAt(selEl, pos);
          if (side) {
            connectorDragRef.current = { elementId: selEl.id, side, from: pos };
            setHoveredConnector(null);
            setActiveTool("arrow");
            setMode("drawing"); setDrawStart(getRotatedAnchor(selEl, side)); setDrawCurrent(pos);
            return;
          }
        }
        // 3) Rotation handle (shapes & text)
        if (selEl && !selEl.locked && selEl.type !== "arrow" && selEl.type !== "line" && selEl.type !== "freehand") {
          const cx = selEl.x + selEl.width / 2;
          const cy = selEl.y + selEl.height / 2;
          const rad = ((selEl.rotation || 0) * Math.PI) / 180;
          const handlePos = rotatePoint({ x: cx, y: selEl.y - ROTATION_KNOB_OFFSET }, cx, cy, rad);
          if (Math.hypot(pos.x - handlePos.x, pos.y - handlePos.y) <= 10) {
            setMode("rotating");
            rotationStartRef.current = {
              cx,
              cy,
              angle: (Math.atan2(pos.y - cy, pos.x - cx) * 180) / Math.PI,
              rotation: selEl.rotation || 0,
            };
            return;
          }
        }
        // 3) Check resize handles on shapes (not arrows/lines, not rotated)
        if (selEl && !selEl.locked && selEl.type !== "arrow" && selEl.type !== "line" && !selEl.rotation) {
          const h = getHandle(pos, selEl);
          if (h) {
            setMode("resizing"); setResizeHandle(h);
            setResizeOrigin({ x: pos.x, y: pos.y, elX: selEl.x, elY: selEl.y, elW: selEl.width, elH: selEl.height, elPoints: selEl.points ? [...selEl.points] : undefined });
            return;
          }
        }
      }
      // 4) Check if clicking on an element
      const hit = [...elements].reverse().find((el) => hitTest(pos, el));
      if (hit) {
        if (e.shiftKey) {
          // Toggle in multi-selection
          setSelectedIds((prev) => { const s = new Set(prev); if (s.has(hit.id)) s.delete(hit.id); else s.add(hit.id); return s; });
        } else {
          // Click selects the whole group when the element belongs to one (Excalidraw-style)
          if (hit.groupId) {
            setSelectedIds(new Set(elements.filter((el) => el.groupId === hit.groupId).map((el) => el.id)));
          } else if (!selectedIds.has(hit.id)) {
            setSelectedIds(new Set([hit.id]));
          }
        }
        if (hit.locked) return; // selectable (to unlock it), never dragged
        setMode("dragging"); setDragOffset({ x: pos.x, y: pos.y }); dragBBoxRef.current = null;
      } else if (e.pointerType === "touch") {
        // One finger on empty canvas pans (two fingers pinch); the marquee needs a mouse or pen
        setSelectedIds(new Set());
        setIsPanning(true);
        setPanStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
      } else {
        // 3) Start marquee on empty space
        if (!e.shiftKey) setSelectedIds(new Set());
        setMode("marquee"); setDrawStart(pos); setMarqueeRect(null);
      }
      return;
    }

    if (activeTool === "eraser") {
      // Eraser works on click and on drag (continuous erase)
      setMode("erasing");
      erasingElementsRef.current = elements;
      eraseAt(pos);
      return;
    }

    if (activeTool === "text") {
      // Create an empty text element and start editing it inline (Excalidraw-style).
      // The editor is focused while this mousedown is dispatched; without this the
      // browser's default mousedown action moves focus to the canvas afterwards,
      // the editor blurs, commits empty text and the element disappears.
      e.preventDefault();
      const nel: FreehandElement = { id: generateId(), type: "text", x: pos.x, y: pos.y, width: 120, height: 24, strokeColor, fillColor: "transparent", strokeWidth, opacity: 1, text: "", fontSize: 16, fontFamily: "hand" };
      const updated = [...elements, nel];
      // Don't push history for the intermediate creation — only the committed text matters
      skipHistoryRef.current = true;
      setElements(updated); emit(updated);
      skipHistoryRef.current = false;
      setSelectedIds(new Set([nel.id]));
      setEditingId(nel.id);
      setEditingText("");
      editingIsNewRef.current = true;
      editingOriginalRef.current = "";
      return;
    }

    // Drawing tools
    setMode("drawing"); setDrawStart(pos); setDrawCurrent(pos);
    if (activeTool === "freehand") setFreehandPoints([pos]);
  };

  // ─── Pointer Move ───
  const handlePointerMove = (e: React.PointerEvent) => {
    const pos = getPos(e);
    mousePosRef.current = pos;

    // Panning
    if (isPanning) {
      setPanOffset({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
      return;
    }

    // Eraser drag: delete everything under the cursor while dragging
    if (mode === "erasing") {
      eraseAt(pos);
      return;
    }

    // Hover highlight in select mode (only while idle)
    if (mode === "idle" && activeTool === "select" && !readOnly) {
      const hit = findTopmost(elements, (el) => hitTest(pos, el));
      const id = hit ? hit.id : null;
      if (id !== hoveredId) setHoveredId(id);
      const sel = selectedIds.size === 1 ? elements.find((el) => selectedIds.has(el.id)) : undefined;
      const side = sel && !sel.locked && canBind(sel) ? connectorAt(sel, pos) : null;
      if (side !== hoveredConnector) setHoveredConnector(side);
    }

    if (mode === "dragging") {
      // Capture the selection bbox once on the first move (selection is committed by then).
      if (!dragBBoxRef.current) {
        const b = getSelectionBBox();
        dragBBoxRef.current = b ?? { x: dragOffset.x, y: dragOffset.y, width: 0, height: 0 };
      }
      const origin = dragBBoxRef.current;
      // Accumulated pointer delta from the drag start: snapping the accumulated
      // candidate (instead of correcting the per-event delta) lets the element
      // leave a guide once the pointer moves past the snap threshold.
      const totalDx = pos.x - dragOffset.x, totalDy = pos.y - dragOffset.y;
      const cand = { x: origin.x + totalDx, y: origin.y + totalDy, width: origin.width, height: origin.height };
      const res = computeAlignGuides(cand, elements, selectedIds);
      const selBBox = getSelectionBBox();
      const fx = selBBox ? cand.x + res.dx - selBBox.x : totalDx;
      const fy = selBBox ? cand.y + res.dy - selBBox.y : totalDy;
      // Only update state when the visible guides actually change (avoids extra re-renders per mousemove)
      if (!guidesEqual(res.guides, guides)) setGuides(res.guides);
      setElements(moveElements(selectedIds, fx, fy));
      return;
    }

    // Rotation drag for shapes/text
    if (mode === "rotating" && rotationStartRef.current && selectedIds.size === 1) {
      const st = rotationStartRef.current;
      let rot = st.rotation + ((Math.atan2(pos.y - st.cy, pos.x - st.cx) * 180) / Math.PI - st.angle);
      if (e.shiftKey) rot = Math.round(rot / 15) * 15;
      const elId = [...selectedIds][0];
      setElements((prev) => {
        const next = prev.map((el) => (el.id === elId ? { ...el, rotation: rot } : el));
        // Keep arrows bound to the rotated element attached to its (rotated) anchors
        return updateBoundArrows(next, new Set([elId]));
      });
      return;
    }

    // Endpoint dragging for arrows/lines
    if (mode === "endpoint" && draggingEndpointIdx !== null && selectedIds.size === 1) {
      const elId = [...selectedIds][0];
      endpointMovedRef.current = true;
      setElements(elements.map((el) => {
        if (el.id !== elId) return el;
        const pts = [...(el.points || [])];
        pts[draggingEndpointIdx] = pos;
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        // Dragging an endpoint detaches it from its shape (re-attached on drop over an anchor)
        const isStart = draggingEndpointIdx === 0;
        return {
          ...el, points: pts, x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs) || 1, height: Math.max(...ys) - Math.min(...ys) || 1,
          startBinding: isStart ? undefined : el.startBinding, endBinding: isStart ? el.endBinding : undefined,
        };
      }));
      // Show anchor hint if near a shape
      const near = findTopmost(elements, (el) => el.id !== elId && canBind(el) && hitTest(pos, el));
      if (near) setHoveredAnchor({ elementId: near.id, side: closestAnchorSide(near, pos) });
      else setHoveredAnchor(null);
      return;
    }

    if (mode === "resizing" && resizeHandle && resizeOrigin && selectedIds.size === 1) {
      const elId = [...selectedIds][0];
      const dx = pos.x - resizeOrigin.x, dy = pos.y - resizeOrigin.y;
      let nx = resizeOrigin.elX, ny = resizeOrigin.elY, nw = resizeOrigin.elW, nh = resizeOrigin.elH;
      if (resizeHandle.includes("e")) nw = Math.max(10, resizeOrigin.elW + dx);
      if (resizeHandle.includes("w")) { nw = Math.max(10, resizeOrigin.elW - dx); nx = resizeOrigin.elX + resizeOrigin.elW - nw; }
      if (resizeHandle.includes("s")) nh = Math.max(10, resizeOrigin.elH + dy);
      if (resizeHandle.includes("n")) { nh = Math.max(10, resizeOrigin.elH - dy); ny = resizeOrigin.elY + resizeOrigin.elH - nh; }
      // Images keep their proportions (the side being dragged sets the scale)
      const resizedEl = elements.find((el) => el.id === elId);
      if (resizedEl?.type === "image" && resizeOrigin.elW > 0 && resizeOrigin.elH > 0) {
        const horizontal = resizeHandle.includes("e") || resizeHandle.includes("w");
        const vertical = resizeHandle.includes("n") || resizeHandle.includes("s");
        const k = horizontal && vertical
          ? Math.max(nw / resizeOrigin.elW, nh / resizeOrigin.elH)
          : horizontal ? nw / resizeOrigin.elW : nh / resizeOrigin.elH;
        nw = Math.max(10, resizeOrigin.elW * k); nh = Math.max(10, resizeOrigin.elH * k);
        nx = resizeHandle.includes("w") ? resizeOrigin.elX + resizeOrigin.elW - nw : resizeOrigin.elX;
        ny = resizeHandle.includes("n") ? resizeOrigin.elY + resizeOrigin.elH - nh : resizeOrigin.elY;
      }
      const resized = elements.map((el) => {
        if (el.id !== elId) return el;
        const updated = { ...el, x: nx, y: ny, width: nw, height: nh };
        // Scale points proportionally for freehand/line/arrow elements
        if (resizeOrigin.elPoints && resizeOrigin.elPoints.length > 0 && resizeOrigin.elW > 0 && resizeOrigin.elH > 0) {
          const scaleX = nw / resizeOrigin.elW;
          const scaleY = nh / resizeOrigin.elH;
          updated.points = resizeOrigin.elPoints.map((p) => ({
            ...p,
            x: nx + (p.x - resizeOrigin.elX) * scaleX,
            y: ny + (p.y - resizeOrigin.elY) * scaleY,
          }));
        }
        return updated;
      });
      // Keep arrows bound to the resized shape attached to its new anchors.
      setElements(updateBoundArrows(resized, new Set([elId])));
      return;
    }

    if (mode === "marquee" && drawStart) {
      const x = Math.min(drawStart.x, pos.x), y = Math.min(drawStart.y, pos.y);
      setMarqueeRect({ x, y, w: Math.abs(pos.x - drawStart.x), h: Math.abs(pos.y - drawStart.y) });
      return;
    }

    if (mode === "drawing") {
      let cur = pos;
      // Alignment guides while drawing shapes / arrows / lines
      if (activeTool !== "freehand" && drawStart) {
        const bbox = {
          x: Math.min(drawStart.x, cur.x), y: Math.min(drawStart.y, cur.y),
          width: Math.abs(cur.x - drawStart.x), height: Math.abs(cur.y - drawStart.y),
        };
        const res = computeAlignGuides(bbox, elements, new Set());
        cur = { x: cur.x + res.dx, y: cur.y + res.dy };
        if (!guidesEqual(res.guides, guides)) setGuides(res.guides);
      }
      setDrawCurrent(cur);
      if (activeTool === "freehand") {
        // Every sample the browser coalesced since the last event: smoother, faster strokes
        const native = e.nativeEvent as PointerEvent;
        const samples = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
        const pts = samples.length > 1 ? samples.map((ev) => ({ ...toWorld(ev.clientX, ev.clientY), ...(ev.pointerType === "mouse" ? {} : { pressure: ev.pressure }) })) : [penPressureRef.current === undefined ? pos : { ...pos, pressure: penPressureRef.current }];
        setFreehandPoints((prev) => prev.concat(pts));
      }
      // Arrow anchor snapping
      if (activeTool === "arrow" || activeTool === "line") {
        const near = findTopmost(elements, (el) => canBind(el) && hitTest(cur, el));
        if (near) setHoveredAnchor({ elementId: near.id, side: closestAnchorSide(near, cur) });
        else setHoveredAnchor(null);
      }
    }
  };

  // ─── Pointer Up ───
  const handlePointerUp = (e: React.PointerEvent) => {
    if (isPanning) {
      // The pan is reported to the parent by the effect above (not an edit)
      setIsPanning(false);
      return;
    }
    const pos = getPos(e);

    if (mode === "erasing") {
      setMode("idle");
      if (erasingDidEraseRef.current) emit(erasingElementsRef.current);
      erasingElementsRef.current = [];
      erasingDidEraseRef.current = false;
      setGuides([]);
      return;
    }

    if (mode === "rotating") {
      setMode("idle");
      rotationStartRef.current = null;
      setGuides([]);
      emit(elements);
      return;
    }

    if (mode === "marquee") {
      if (marqueeRect && (marqueeRect.w > 5 || marqueeRect.h > 5)) {
        const ids = new Set<string>();
        for (const el of elements) {
          const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
          if (cx >= marqueeRect.x && cx <= marqueeRect.x + marqueeRect.w && cy >= marqueeRect.y && cy <= marqueeRect.y + marqueeRect.h) ids.add(el.id);
        }
        setSelectedIds(ids);
      }
      setMode("idle"); setDrawStart(null); setMarqueeRect(null); return;
    }

    if (mode === "dragging") { setMode("idle"); setGuides([]); dragBBoxRef.current = null; emit(elements); return; }
    if (mode === "resizing") { setMode("idle"); setResizeHandle(null); setResizeOrigin(null); setGuides([]); emit(elements); return; }
    if (mode === "endpoint" && !endpointMovedRef.current) {
      // A click on the handle without dragging: nothing changed
      setMode("idle"); setDraggingEndpointIdx(null); setHoveredAnchor(null); setGuides([]);
      return;
    }
    if (mode === "endpoint") {
      // Snap endpoint to anchor if hovering one
      if (hoveredAnchor && draggingEndpointIdx !== null && selectedIds.size === 1) {
        const elId = [...selectedIds][0];
        const targetEl = elements.find((el) => el.id === hoveredAnchor.elementId);
        if (targetEl) {
          const anchorPt = getRotatedAnchor(targetEl, hoveredAnchor.side);
          const snapped = elements.map((el) => {
            if (el.id !== elId) return el;
            const pts = [...(el.points || [])];
            pts[draggingEndpointIdx] = anchorPt;
            const binding: ConnectionBinding = { elementId: hoveredAnchor.elementId, anchorSide: hoveredAnchor.side };
            const updated = { ...el, points: pts };
            if (draggingEndpointIdx === 0) updated.startBinding = binding;
            else updated.endBinding = binding;
            const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
            updated.x = Math.min(...xs); updated.y = Math.min(...ys);
            updated.width = Math.max(...xs) - updated.x || 1; updated.height = Math.max(...ys) - updated.y || 1;
            return updated;
          });
          setElements(snapped);
          setMode("idle"); setDraggingEndpointIdx(null); setHoveredAnchor(null); setGuides([]);
          // Emit the snapped array — the closure's elements predate the snap.
          emit(snapped);
          return;
        }
      }
      setMode("idle"); setDraggingEndpointIdx(null); setHoveredAnchor(null); setGuides([]); emit(elements); return;
    }

    if (mode !== "drawing" || !drawStart) { setMode("idle"); setGuides([]); return; }

    // Finalize drawing
    const endPt = drawCurrent || pos;
    let newEl: FreehandElement | null = null;
    if (activeTool === "freehand") {
      // A single tap leaves a dot: duplicate the point so it has an outline
      const pts = freehandPoints.length === 1 ? [freehandPoints[0], { ...freehandPoints[0], x: freehandPoints[0].x + 0.5 }] : freehandPoints;
      if (pts.length >= 2) {
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        newEl = { id: generateId(), type: "freehand", x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs) || 1, height: Math.max(...ys) - Math.min(...ys) || 1, strokeColor, fillColor: "transparent", strokeWidth, opacity: 1, points: pts, ...DEFAULT_SKETCH_STYLE, seed: randomSeed() };
      }
    } else if (activeTool === "sticky") {
      // A click drops a standard note centred on the pointer; a drag sizes it
      const w = Math.abs(endPt.x - drawStart.x), h = Math.abs(endPt.y - drawStart.y);
      const sized = w > 20 && h > 20;
      newEl = {
        id: generateId(), type: "sticky",
        x: sized ? Math.min(drawStart.x, endPt.x) : drawStart.x - STICKY_SIZE / 2,
        y: sized ? Math.min(drawStart.y, endPt.y) : drawStart.y - STICKY_SIZE / 2,
        width: sized ? w : STICKY_SIZE, height: sized ? h : STICKY_SIZE,
        strokeColor: "#1e1e1e", fillColor: stickyColor, strokeWidth: 1, opacity: 1, text: "", fontFamily: "hand",
      };
    } else if (activeTool === "arrow" || activeTool === "line") {
      let startBinding: ConnectionBinding | undefined, endBinding: ConnectionBinding | undefined;
      let sp = drawStart, ep = endPt;
      // Pulled from a connector: it starts at that element and side, whatever lies under the point
      const pulled = connectorDragRef.current;
      const startShape = pulled
        ? elements.find((el) => el.id === pulled.elementId)
        : elements.find((el) => canBind(el) && hitTest(drawStart, el));
      const endShape = hoveredAnchor ? elements.find((el) => el.id === hoveredAnchor.elementId) : elements.find((el) => canBind(el) && hitTest(endPt, el));
      if (startShape) { const side = pulled ? pulled.side : closestAnchorSide(startShape, drawStart); startBinding = { elementId: startShape.id, anchorSide: side }; sp = getRotatedAnchor(startShape, side); }
      if (endShape && endShape.id !== startShape?.id) { const side = hoveredAnchor?.elementId === endShape.id ? hoveredAnchor.side : closestAnchorSide(endShape, endPt); endBinding = { elementId: endShape.id, anchorSide: side }; ep = getRotatedAnchor(endShape, side); }
      // A click on a connector (no real drag) draws nothing
      if (!pulled || Math.hypot(pos.x - pulled.from.x, pos.y - pulled.from.y) > 12) newEl = { id: generateId(), type: activeTool, x: Math.min(sp.x, ep.x), y: Math.min(sp.y, ep.y), width: Math.abs(ep.x - sp.x) || 1, height: Math.abs(ep.y - sp.y) || 1, strokeColor, fillColor: "transparent", strokeWidth, opacity: 1, points: [sp, ep], endArrowhead: activeTool === "arrow", startBinding, endBinding, ...DEFAULT_SKETCH_STYLE, seed: randomSeed() };
    } else {
      const x = Math.min(drawStart.x, endPt.x), y = Math.min(drawStart.y, endPt.y);
      const w = Math.abs(endPt.x - drawStart.x), h = Math.abs(endPt.y - drawStart.y);
      if (w > 3 || h > 3) newEl = { id: generateId(), type: activeTool as FreehandElementType, x, y, width: w, height: h, strokeColor, fillColor, strokeWidth, opacity: 1, fontFamily: "hand", ...DEFAULT_SKETCH_STYLE, seed: randomSeed() };
    }

    if (newEl) {
      const updated = [...elements, newEl];
      setElements(updated); emit(updated);
      // Freehand tool stays active for continuous drawing; other tools auto-select the new element
      if (activeTool !== "freehand") {
        setSelectedIds(new Set([newEl.id]));
        setActiveTool("select");
      }
      // A new note opens for typing right away (Miro-style)
      if (newEl.type === "sticky") {
        setEditingId(newEl.id);
        setEditingText("");
        editingIsNewRef.current = false;
        editingOriginalRef.current = "";
      }
    }
    // Back to selecting after an arrow pulled from a connector (even when nothing was drawn)
    if (connectorDragRef.current) { connectorDragRef.current = null; setActiveTool("select"); }
    setMode("idle"); setDrawStart(null); setDrawCurrent(null); setFreehandPoints([]); setHoveredAnchor(null); setGuides([]);
  };

  // ─── Pointer routing: mouse, pen and touch (one finger draws, two pinch and pan) ───
  const pointersRef = useRef(new Map<number, FreehandPoint>());
  const pinchRef = useRef<{ dist: number; center: FreehandPoint; zoom: number; pan: FreehandPoint } | null>(null);
  // After a pinch, the finger still down must not start or continue anything
  const gestureEndedRef = useRef(false);
  const lastTapRef = useRef<{ at: number; x: number; y: number } | null>(null);
  const lastPointerTypeRef = useRef<string>("mouse");

  const screenPoint = (e: { clientX: number; clientY: number }): FreehandPoint => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return rect ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : { x: 0, y: 0 };
  };

  /** Drop the gesture in progress without saving it (a second finger came down, or the browser cancelled it). */
  const cancelInteraction = () => {
    const committed = historyRef.current[historyIndexRef.current];
    if (committed && ["dragging", "resizing", "rotating", "endpoint", "erasing"].includes(modeRef.current)) setElements(committed);
    setMode("idle"); setIsPanning(false);
    setDrawStart(null); setDrawCurrent(null); setFreehandPoints([]); setMarqueeRect(null);
    setResizeHandle(null); setResizeOrigin(null); setDraggingEndpointIdx(null);
    setHoveredAnchor(null); setGuides([]);
    rotationStartRef.current = null; dragBBoxRef.current = null;
    if (connectorDragRef.current) { connectorDragRef.current = null; setActiveTool("select"); }
    erasingElementsRef.current = []; erasingDidEraseRef.current = false;
  };

  const twoPointers = (): [FreehandPoint, FreehandPoint] => {
    const [a, b] = [...pointersRef.current.values()];
    return [a, b];
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    lastPointerTypeRef.current = e.pointerType;
    penPressureRef.current = e.pointerType === "mouse" ? undefined : e.pressure;
    if (e.pointerType === "touch") {
      pointersRef.current.set(e.pointerId, screenPoint(e));
      if (pointersRef.current.size === 2) {
        cancelInteraction();
        const [a, b] = twoPointers();
        pinchRef.current = {
          dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
          center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          zoom: zoomRef.current,
          pan: panOffsetRef.current,
        };
        gestureEndedRef.current = true;
        return;
      }
      if (pointersRef.current.size > 2 || gestureEndedRef.current) return;
      // Double tap acts as a double click (not every touch browser sends dblclick)
      const now = Date.now();
      const last = lastTapRef.current;
      if (last && now - last.at < 300 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 24) {
        lastTapRef.current = null;
        cancelInteraction();
        handleDoubleClick(e);
        return;
      }
      lastTapRef.current = { at: now, x: e.clientX, y: e.clientY };
    } else if (e.button !== 0 && e.button !== 1) {
      return; // right button: only the context menu
    }
    // Keep receiving the gesture's events outside the canvas: a stroke or drag
    // that leaves it continues instead of being lost.
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    handlePointerDown(e);
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType !== "mouse" && e.buttons) penPressureRef.current = e.pressure;
    if (e.pointerType === "touch") {
      if (!pointersRef.current.has(e.pointerId)) return;
      pointersRef.current.set(e.pointerId, screenPoint(e));
      const pinch = pinchRef.current;
      if (pinch && pointersRef.current.size >= 2) {
        const [a, b] = twoPointers();
        const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const z = clampZoom(pinch.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.dist));
        // The world point that was under the fingers stays under them
        const wx = (pinch.center.x - pinch.pan.x) / pinch.zoom, wy = (pinch.center.y - pinch.pan.y) / pinch.zoom;
        const nextPan = { x: center.x - wx * z, y: center.y - wy * z };
        zoomRef.current = z; panOffsetRef.current = nextPan;
        setZoom(z); setPanOffset(nextPan);
        return;
      }
      if (gestureEndedRef.current) return;
    }
    handlePointerMove(e);
  };

  const onCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    penPressureRef.current = undefined;
    if (e.pointerType === "touch") {
      pointersRef.current.delete(e.pointerId);
      if (pinchRef.current && pointersRef.current.size < 2) {
        pinchRef.current = null;
        reportedZoomRef.current = zoomRef.current;
        onZoomChange?.(zoomRef.current);
      }
      if (gestureEndedRef.current) {
        if (pointersRef.current.size === 0) gestureEndedRef.current = false;
        return;
      }
    } else if (e.button === 2) {
      return;
    }
    handlePointerUp(e);
  };

  const onCanvasPointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) { pinchRef.current = null; gestureEndedRef.current = false; }
    cancelInteraction();
  };

  // ─── Double-click: edit text inside an element, or create a text element on empty canvas ───
  const handleDoubleClick = (e: React.MouseEvent) => {
    if (readOnly) return;
    const pos = getPos(e);
    const hit = findTopmost(elements, (el) => hitTest(pos, el));
    if (hit?.locked || hit?.type === "image") return;
    if (hit) {
      setEditingId(hit.id);
      setEditingText(hit.text || "");
      editingIsNewRef.current = false;
      editingOriginalRef.current = hit.text || "";
    } else if (activeTool === "select") {
      // Double-click on empty canvas creates a text element (Excalidraw-style)
      const nel: FreehandElement = { id: generateId(), type: "text", x: pos.x, y: pos.y, width: 120, height: 24, strokeColor, fillColor: "transparent", strokeWidth, opacity: 1, text: "", fontSize: 16, fontFamily: "hand" };
      const updated = [...elements, nel];
      skipHistoryRef.current = true;
      setElements(updated); emit(updated);
      skipHistoryRef.current = false;
      setSelectedIds(new Set([nel.id]));
      setEditingId(nel.id);
      setEditingText("");
      editingIsNewRef.current = true;
      editingOriginalRef.current = "";
    }
  };

  const commitTextEdit = () => {
    if (!editingId) return;
    const el = elements.find((e) => e.id === editingId);
    const text = editingText.replace(/\s+$/, ""); // trim trailing whitespace only
    if (el && !text.trim()) {
      // Empty text: remove the element if it was just created, otherwise revert to original
      if (editingIsNewRef.current) {
        const updated = elements.filter((e) => e.id !== editingId);
        setElements(updated); emit(updated);
        setSelectedIds(new Set());
      } else {
        const updated = elements.map((e) => (e.id === editingId ? { ...e, text: editingOriginalRef.current } : e));
        setElements(updated); emit(updated);
      }
    } else if (el) {
      const fs = el.fontSize || 16;
      const lines = text.split("\n").length;
      const updated = elements.map((e) => {
        if (e.id !== editingId) return e;
        // Only standalone text elements auto-size; shapes keep their real size
        if (el.type === "text") {
          return { ...e, text, width: Math.max(20, measureTextWidth(text, fs, e.fontFamily) + 12), height: lines * fs * 1.25 + 4 };
        }
        return { ...e, text };
      });
      setElements(updated);
      emit(updated);
    }
    setEditingId(null);
    setEditingText("");
    editingIsNewRef.current = false;
  };

  const cancelTextEdit = () => {
    if (!editingId) return;
    const el = elements.find((e) => e.id === editingId);
    if (el && editingIsNewRef.current) {
      const updated = elements.filter((e) => e.id !== editingId);
      setElements(updated); emit(updated);
      setSelectedIds(new Set());
    } else if (el) {
      const updated = elements.map((e) => (e.id === editingId ? { ...e, text: editingOriginalRef.current } : e));
      setElements(updated); emit(updated);
    }
    setEditingId(null);
    setEditingText("");
    editingIsNewRef.current = false;
  };

  // ─── Context Menu ───
  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    // Read-only viewers (shared links) get no editing menu at all
    if (readOnly) return;
    const pos = getPos(e);
    const screenPos = getScreenPos(e);
    // Select element under cursor if not already selected
    const hit = [...elements].reverse().find((el) => hitTest(pos, el));
    if (hit && !selectedIds.has(hit.id)) {
      setSelectedIds(new Set([hit.id]));
    }
    setContextMenu({ x: screenPos.x, y: screenPos.y });
  };

  // Layer order operations
  const bringToFront = () => {
    if (selectedIds.size === 0) return;
    const sel = elements.filter((el) => selectedIds.has(el.id));
    const rest = elements.filter((el) => !selectedIds.has(el.id));
    const updated = [...rest, ...sel];
    setElements(updated); emit(updated);
  };
  const sendToBack = () => {
    if (selectedIds.size === 0) return;
    const sel = elements.filter((el) => selectedIds.has(el.id));
    const rest = elements.filter((el) => !selectedIds.has(el.id));
    const updated = [...sel, ...rest];
    setElements(updated); emit(updated);
  };
  const bringForward = () => {
    if (selectedIds.size === 0) return;
    const updated = [...elements];
    for (let i = updated.length - 2; i >= 0; i--) {
      if (selectedIds.has(updated[i].id) && !selectedIds.has(updated[i + 1].id)) {
        [updated[i], updated[i + 1]] = [updated[i + 1], updated[i]];
      }
    }
    setElements(updated); emit(updated);
  };
  const sendBackward = () => {
    if (selectedIds.size === 0) return;
    const updated = [...elements];
    for (let i = 1; i < updated.length; i++) {
      if (selectedIds.has(updated[i].id) && !selectedIds.has(updated[i - 1].id)) {
        [updated[i], updated[i - 1]] = [updated[i - 1], updated[i]];
        i++; // skip the swapped element
      }
    }
    setElements(updated); emit(updated);
  };
  const duplicateSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const newIds = new Set<string>();
    // Duplicated elements keep their grouping, but form a NEW group (so they don't merge with the original)
    const newGroupId = generateId();
    const anyGrouped = elements.some((el) => selectedIds.has(el.id) && el.groupId);
    const duped = elements.filter((el) => selectedIds.has(el.id)).map((el) => {
      const nid = generateId();
      newIds.add(nid);
      return { ...el, id: nid, x: el.x + 20, y: el.y + 20, points: el.points?.map((p) => ({ ...p, x: p.x + 20, y: p.y + 20 })), startBinding: undefined, endBinding: undefined, groupId: anyGrouped ? newGroupId : undefined, locked: undefined };
    });
    const updated = [...elements, ...duped];
    setElements(updated); emit(updated); setSelectedIds(newIds);
  }, [elements, selectedIds, emit]);

  // ─── Group / ungroup (2+ selected) ───
  const groupSelected = useCallback(() => {
    if (selectedIds.size < 2) return;
    const gid = generateId();
    const updated = elements.map((el) => (selectedIds.has(el.id) ? { ...el, groupId: gid } : el));
    setElements(updated); emit(updated);
  }, [elements, selectedIds, emit]);

  const ungroupSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const updated = elements.map((el) => (selectedIds.has(el.id) ? { ...el, groupId: undefined } : el));
    setElements(updated); emit(updated);
  }, [elements, selectedIds, emit]);

  // True when every selected element belongs to the same group
  const allSameGroup = (() => {
    if (selectedIds.size === 0) return false;
    const ids = elements.filter((el) => selectedIds.has(el.id));
    if (ids.some((el) => !el.groupId)) return false;
    return new Set(ids.map((el) => el.groupId)).size === 1;
  })();

  // ─── Alignment & distribution (2+ selected) ───
  // Locked elements in the selection act as fixed references: only the others move.
  const alignSelected = (axis: "x" | "y", mode: "min" | "center" | "max") => {
    const sel = elements.filter((el) => selectedIds.has(el.id));
    if (sel.length < 2 || !sel.some((el) => !el.locked)) return;
    const target =
      axis === "x"
        ? mode === "min"
          ? Math.min(...sel.map((el) => el.x))
          : mode === "max"
            ? Math.max(...sel.map((el) => el.x + el.width))
            : sel.reduce((s, el) => s + el.x + el.width / 2, 0) / sel.length
        : mode === "min"
          ? Math.min(...sel.map((el) => el.y))
          : mode === "max"
            ? Math.max(...sel.map((el) => el.y + el.height))
            : sel.reduce((s, el) => s + el.y + el.height / 2, 0) / sel.length;
    const updated = elements.map((el) => {
      if (!selectedIds.has(el.id)) return el;
      const dx = axis === "x" ? target - (mode === "max" ? el.x + el.width : mode === "center" ? el.x + el.width / 2 : el.x) : 0;
      const dy = axis === "y" ? target - (mode === "max" ? el.y + el.height : mode === "center" ? el.y + el.height / 2 : el.y) : 0;
      if (el.locked) return el;
      return shiftElement(el, dx, dy);
    });
    setElements(updated); emit(updated);
  };

  const distributeSelected = (axis: "x" | "y") => {
    const sel = elements.filter((el) => selectedIds.has(el.id));
    if (sel.length < 3 || !sel.some((el) => !el.locked)) return;
    const center = (el: FreehandElement) => (axis === "x" ? el.x + el.width / 2 : el.y + el.height / 2);
    const sorted = [...sel].sort((a, b) => center(a) - center(b));
    const first = center(sorted[0]);
    const last = center(sorted[sorted.length - 1]);
    const gap = (last - first) / (sorted.length - 1);
    const updated = elements.map((el) => {
      if (!isEditable(el)) return el;
      const idx = sorted.findIndex((s) => s.id === el.id);
      const delta = first + gap * idx - center(el);
      return shiftElement(el, axis === "x" ? delta : 0, axis === "y" ? delta : 0);
    });
    setElements(updated); emit(updated);
  };

  // ─── Arrow/line style toggles (single selected) ───
  const toggleArrowProp = (prop: "dashed" | "startArrowhead" | "endArrowhead") => {
    const el = elements.find((e) => selectedIds.has(e.id));
    if (!el || el.locked || (el.type !== "arrow" && el.type !== "line")) return;
    const next = prop === "dashed" ? !el.dashed : prop === "startArrowhead" ? !el.startArrowhead : !el.endArrowhead;
    const updated = elements.map((e) => (e.id === el.id ? { ...e, [prop]: next } : e));
    setElements(updated); emit(updated);
  };

  // ─── Rectangle border radius (single selected) ───
  const onBorderRadius = (r: number) => {
    const updated = elements.map((el) => (isEditable(el) && el.type === "rectangle" ? { ...el, borderRadius: r } : el));
    setElements(updated); emit(updated, "borderRadius");
  };

  // ─── Text font size (single selected) ───
  const onFontSize = (fs: number) => {
    const updated = elements.map((el) => {
      if (!isEditable(el) || el.type !== "text") return el;
      const lines = (el.text || "").split("\n").length;
      return { ...el, fontSize: fs, width: Math.max(20, measureTextWidth(el.text || "", fs, el.fontFamily) + 12), height: lines * fs * 1.25 + 4 };
    });
    setElements(updated); emit(updated, "fontSize");
  };

  // ─── Delete ───
  const handleDelete = useCallback(() => {
    if (selectedIds.size === 0) return;
    const removable = new Set([...selectedIds].filter((id) => !elements.find((el) => el.id === id)?.locked));
    if (removable.size === 0) return;
    const updated = removeWithBoundArrows(elements, removable);
    setElements(updated); emit(updated); setSelectedIds(new Set());
  }, [elements, selectedIds, emit]);

  // ─── Lock / unlock selection (Ctrl/Cmd+Shift+L) ───
  const toggleLockSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const selected = elements.filter((el) => selectedIds.has(el.id));
    const lock = !selected.every((el) => el.locked); // mixed selection -> lock all
    const updated = elements.map((el) => (selectedIds.has(el.id) ? { ...el, locked: lock || undefined } : el));
    setElements(updated); emit(updated);
  }, [elements, selectedIds, emit]);

  // ─── Fit content to viewport (F) ───
  const fitToContent = useCallback(() => {
    if (elements.length === 0) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const el of elements) {
      minX = Math.min(minX, el.x); minY = Math.min(minY, el.y);
      maxX = Math.max(maxX, el.x + el.width); maxY = Math.max(maxY, el.y + el.height);
    }
    const contentW = maxX - minX;
    const contentH = maxY - minY;
    if (contentW <= 0 || contentH <= 0 || canvasSize.width <= 0 || canvasSize.height <= 0) return;
    const pad = 60;
    const scale = Math.min((canvasSize.width - pad) / contentW, (canvasSize.height - pad) / contentH);
    const fitZoom = Math.max(0.2, Math.min(scale, 1.5));
    setPanOffset({
      x: (canvasSize.width - contentW * fitZoom) / 2 - minX * fitZoom,
      y: (canvasSize.height - contentH * fitZoom) / 2 - minY * fitZoom,
    });
    setZoom(fitZoom);
    reportedZoomRef.current = fitZoom;
    onZoomChange?.(fitZoom);
  }, [elements, canvasSize, onZoomChange]);

  // Latest fit for the imperative handle (declared earlier than fitToContent)
  fitRef.current = fitToContent;

  // ─── Images: insert from paste, drop or the file picker ───
  const canInsertImages = !readOnly && !!imageStore?.save;
  const imageInputRef = useRef<HTMLInputElement>(null);
  const imageErrorKey = (err: unknown): string => {
    if (err instanceof ImageTooLargeError) return "freehand.imageTooLarge";
    const status = apiErrorStatus(err);
    if (status === 413) return "freehand.imageTooLarge";
    if (status === 409) return "freehand.imageLimit";
    if (status === 415 || status === 422) return "freehand.imageUnsupported";
    // The browser couldn't decode the file
    if (status === undefined && err instanceof DOMException) return "freehand.imageUnsupported";
    return "freehand.imageUploadFailed";
  };

  /** Center of the visible canvas, in world coordinates. */
  const viewCenter = (): FreehandPoint => ({ x: (canvasSize.width / 2 - panOffset.x) / zoom, y: (canvasSize.height / 2 - panOffset.y) / zoom });
  /** Where pasted things go: under the pointer when it's over the canvas, else the view's center. */
  const pastePoint = (): FreehandPoint => (pointerOverCanvasRef.current ? mousePosRef.current : viewCenter());

  /** Add new elements on top (one undo step) and select them. */
  const addElements = (added: FreehandElement[]) => {
    if (added.length === 0) return;
    const updated = [...elementsRef.current, ...added];
    setElements(updated); emit(updated);
    setSelectedIds(new Set(added.map((el) => el.id)));
    setActiveTool("select");
  };

  const insertImages = async (files: File[], at: FreehandPoint) => {
    const save = imageStoreRef.current?.save;
    if (readOnly || !save) return;
    const images = files.filter(isInsertableImage);
    if (images.length === 0) { setNotice(t("freehand.imageUnsupported")); return; }
    setUploadingImages((n) => n + images.length);
    const added: FreehandElement[] = [];
    for (const [i, file] of images.entries()) {
      try {
        const prepared = await prepareImage(file);
        const fileId = await save(prepared.blob);
        // Already decoded here: no need to download what was just uploaded
        if (!imagesRef.current.get(fileId)?.bitmap) void decodeImage(fileId, Promise.resolve(prepared.blob));
        const size = fitWithin(prepared.width, prepared.height, INSERTED_IMAGE_SIDE);
        added.push({
          id: generateId(), type: "image",
          x: at.x - size.width / 2 + i * 24, y: at.y - size.height / 2 + i * 24, width: size.width, height: size.height,
          strokeColor: "transparent", fillColor: "transparent", strokeWidth: 1, opacity: 1,
          fileId, mimeType: prepared.blob.type,
        });
      } catch (err) {
        setNotice(t(imageErrorKey(err)));
      } finally {
        setUploadingImages((n) => n - 1);
      }
    }
    addElements(added);
  };

  // ─── System clipboard: copy/paste between diagrams, tabs and other apps ───
  /** Paste copied elements centred on `at`; images from another diagram get stored here first. */
  const pasteElements = async (payload: Pick<FreehandClipboard, "elements" | "files">, at: FreehandPoint) => {
    const copied = payload.elements;
    if (copied.length === 0) return;
    const save = imageStoreRef.current?.save;
    const pending = Object.entries(payload.files ?? {})
      .filter(([id]) => copied.some((el) => el.fileId === id) && !imagesRef.current.get(id)?.bitmap);
    if (pending.length > 0 && save) {
      setUploadingImages((n) => n + pending.length);
      await Promise.all(pending.map(async ([id, url]) => {
        try {
          const blob = dataUrlToBlob(url);
          // Same bytes, same id (SHA-256): the elements keep pointing at it
          if ((await save(blob)) === id) void decodeImage(id, Promise.resolve(blob));
        } catch (err) {
          setNotice(t(imageErrorKey(err)));
        } finally {
          setUploadingImages((n) => n - 1);
        }
      }));
    }
    const cx = copied.reduce((sum, el) => sum + el.x + el.width / 2, 0) / copied.length;
    const cy = copied.reduce((sum, el) => sum + el.y + el.height / 2, 0) / copied.length;
    addElements(cloneForPaste(copied, at.x - cx, at.y - cy, generateId));
  };

  /** Put elements on the clipboard (the event's, or the async API from a menu). */
  const writeClipboard = (els: FreehandElement[], data?: DataTransfer | null) => {
    clipboardRef.current = els.map((el) => ({ ...el }));
    const text = serializeClipboard(els);
    if (data) data.setData("text/plain", text);
    // Images travel with their bytes (read asynchronously, written right after)
    const files = [...new Set(els.filter((el) => el.type === "image" && el.fileId).map((el) => el.fileId!))]
      .map((id) => [id, imagesRef.current.get(id)?.blob] as const)
      .filter((entry): entry is readonly [string, Blob] => !!entry[1]);
    if (files.length === 0) {
      if (!data) void navigator.clipboard?.writeText(text).catch(() => {});
      return;
    }
    void Promise.all(files.map(async ([id, blob]) => [id, await blobToDataUrl(blob)] as const))
      .then((entries) => navigator.clipboard?.writeText(serializeClipboard(els, Object.fromEntries(entries))))
      .catch(() => {});
  };

  const selectionForClipboard = (forCut: boolean) =>
    elementsRef.current.filter((el) => selectedIds.has(el.id) && (!forCut || !el.locked));

  // Handlers read the latest render through this ref (the listeners are attached once)
  const clipboardHandlersRef = useRef<Record<"copy" | "cut" | "paste", (e: ClipboardEvent) => void> | null>(null);
  clipboardHandlersRef.current = {
    copy: (e) => {
      const els = selectionForClipboard(false);
      if (els.length === 0) return;
      e.preventDefault();
      writeClipboard(els, e.clipboardData);
    },
    cut: (e) => {
      const els = selectionForClipboard(true);
      if (els.length === 0) return;
      e.preventDefault();
      writeClipboard(els, e.clipboardData);
      handleDelete();
    },
    paste: (e) => {
      const data = e.clipboardData;
      if (!data) return;
      const at = pastePoint();
      const files = Array.from(data.files);
      if (files.length > 0) {
        if (!canInsertImages) return;
        e.preventDefault();
        void insertImages(files, at);
        return;
      }
      const text = data.getData("text/plain");
      const payload = parseClipboard(text);
      if (payload) { e.preventDefault(); void pasteElements(payload, at); return; }
      if (text.trim()) {
        // Plain text from anywhere becomes a text element
        e.preventDefault();
        const content = text.replace(/\r\n?/g, "\n").slice(0, 5000);
        const fs = 16;
        const w = Math.max(20, measureTextWidth(content, fs, "hand") + 12);
        const h = content.split("\n").length * fs * TEXT_LINE_HEIGHT + 4;
        addElements([{ id: generateId(), type: "text", x: at.x - w / 2, y: at.y - h / 2, width: w, height: h, strokeColor, fillColor: "transparent", strokeWidth, opacity: 1, text: content, fontSize: fs, fontFamily: "hand" }]);
        return;
      }
      // Nothing usable on the system clipboard: fall back to the last in-app copy
      if (clipboardRef.current.length > 0) { e.preventDefault(); void pasteElements({ elements: clipboardRef.current }, at); }
    },
  };
  useEffect(() => {
    if (readOnly) return;
    const route = (kind: "copy" | "cut" | "paste") => (e: Event) => {
      const a = document.activeElement;
      // Inputs (and the inline text editor) keep their own clipboard behaviour
      if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || (a as HTMLElement).isContentEditable)) return;
      // Text selected on the page is what the user means to copy
      if (kind !== "paste" && window.getSelection()?.toString()) return;
      clipboardHandlersRef.current?.[kind](e as ClipboardEvent);
    };
    const onCopy = route("copy"), onCut = route("cut"), onPaste = route("paste");
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCut);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCut);
      document.removeEventListener("paste", onPaste);
    };
  }, [readOnly]);

  // ─── Switching tools drops the selection (its style panel would cover the canvas) ───
  const chooseTool = useCallback((tool: FreehandTool) => {
    setActiveTool(tool);
    if (tool !== "select") setSelectedIds(new Set());
    setMode("idle");
    setHoveredId(null);
    setGuides([]);
  }, []);

  // ─── Keyboard ───
  useEffect(() => {
    if (readOnly) return;

    const isTypingTarget = (): boolean => {
      const a = document.activeElement;
      return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || (a as HTMLElement).isContentEditable);
    };

    const toolShortcuts: Record<string, FreehandTool> = {
      v: "select", h: "hand", r: "rectangle", d: "diamond", o: "ellipse",
      a: "arrow", l: "line", t: "text", n: "sticky", p: "freehand", e: "eraser",
    };

    const onKey = (e: KeyboardEvent) => {
      // Ignore while editing inline text or typing in any input (chat, search, etc.)
      if (editingId || isTypingTarget()) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Undo / redo
      if (mod && key === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && key === "y") { e.preventDefault(); redo(); return; }

      // Duplicate (Excalidraw-style)
      if (mod && key === "d") { e.preventDefault(); duplicateSelected(); return; }

      // Group / ungroup
      if (mod && key === "g") { e.preventDefault(); if (e.shiftKey) ungroupSelected(); else groupSelected(); return; }

      // Select all / copy / cut / paste
      if (mod && key === "a" && activeTool === "select") { e.preventDefault(); setSelectedIds(new Set(elements.map((el) => el.id))); return; }
      // Copy / cut / paste go through the clipboard events (see "System clipboard" below)

      // Delete
      if ((e.key === "Delete" || e.key === "Backspace") && selectedIds.size > 0) { e.preventDefault(); handleDelete(); return; }

      // Enter: type into the selected shape, note or text (Excalidraw-style)
      if (e.key === "Enter" && !mod && selectedIds.size === 1) {
        const sel = elements.find((el) => selectedIds.has(el.id));
        if (sel && !sel.locked && (isShape(sel) || sel.type === "text")) {
          e.preventDefault();
          setEditingId(sel.id);
          setEditingText(sel.text || "");
          editingIsNewRef.current = false;
          editingOriginalRef.current = sel.text || "";
          return;
        }
      }

      // Escape: clear selection and return to the select tool
      if (e.key === "Escape") { setSelectedIds(new Set()); setActiveTool("select"); setMode("idle"); setHoveredId(null); setGuides([]); return; }

      // Nudge selected elements with arrow keys (Shift = 10px)
      if (selectedIds.size > 0 && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const moved = moveElements(selectedIds, dx, dy);
        setElements(moved); emit(moved);
        return;
      }

      // Lock / unlock selection
      if (mod && e.shiftKey && key === "l") { e.preventDefault(); toggleLockSelected(); return; }

      // Fit content to viewport
      if (key === "f" && !mod && !e.altKey) { e.preventDefault(); fitToContent(); return; }

      // Tool shortcuts (single letters)
      if (!mod && !e.altKey && toolShortcuts[key]) {
        e.preventDefault();
        chooseTool(toolShortcuts[key]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [readOnly, editingId, selectedIds, handleDelete, elements, activeTool, emit, undo, redo, duplicateSelected, moveElements, fitToContent, groupSelected, ungroupSelected, toggleLockSelected, chooseTool]);

  // ─── Handwriting font (Caveat) loads asynchronously ───
  // Text measured before it arrives used the fallback font's metrics, and the canvas
  // isn't repainted by the browser: re-measure handwritten text and redraw once loaded.
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts?.load) return;
    let cancelled = false;
    document.fonts.load('16px "Caveat"').then(() => {
      if (cancelled) return;
      labelCache.clear();
      setElements((prev) => prev.map((el) =>
        el.type === "text" && el.fontFamily === "hand"
          ? { ...el, width: Math.max(20, measureTextWidth(el.text || "", el.fontSize || 16, el.fontFamily) + 12) }
          : el,
      ));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // ─── Space key = temporary pan ───
  useEffect(() => {
    const isTyping = (el: Element | null) =>
      !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el as HTMLElement).isContentEditable);
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTyping(document.activeElement)) return;
      if (document.activeElement === document.body || pointerOverCanvasRef.current) {
        spaceDownRef.current = true;
        e.preventDefault(); // also keeps Space from "clicking" a focused toolbar button
      }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") spaceDownRef.current = false; };
    const blur = () => { spaceDownRef.current = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur-sm", blur);
    };
  }, []);

  // ─── Zoom ───
  // Zoom to `next`, keeping the screen point `anchor` over the same world point.
  // screen = world * zoom + panOffset  →  pan' = anchor - (anchor - pan) / zoom * next
  const zoomAt = useCallback((next: number, anchor: FreehandPoint) => {
    const prev = zoomRef.current;
    const z = clampZoom(next);
    if (z === prev) return;
    const pan = panOffsetRef.current;
    const nextPan = { x: anchor.x - ((anchor.x - pan.x) / prev) * z, y: anchor.y - ((anchor.y - pan.y) / prev) * z };
    zoomRef.current = z; panOffsetRef.current = nextPan;
    setZoom(z);
    setPanOffset(nextPan);
    // Tell the parent once the gesture settles (its toolbar shows the level and saves it)
    if (zoomReportTimeoutRef.current !== null) window.clearTimeout(zoomReportTimeoutRef.current);
    zoomReportTimeoutRef.current = window.setTimeout(() => {
      zoomReportTimeoutRef.current = null;
      reportedZoomRef.current = zoomRef.current;
      onZoomChange?.(zoomRef.current);
    }, 150);
  }, [onZoomChange]);

  // Zoom set by the parent (toolbar buttons, reset): anchored at the canvas center
  useEffect(() => {
    if (zoomProp === reportedZoomRef.current) return;
    reportedZoomRef.current = zoomProp;
    if (Math.abs(zoomProp - zoomRef.current) < 1e-6) return;
    const prev = zoomRef.current;
    const z = clampZoom(zoomProp);
    const anchor = { x: canvasSize.width / 2, y: canvasSize.height / 2 };
    setPanOffset((pan) => ({ x: anchor.x - ((anchor.x - pan.x) / prev) * z, y: anchor.y - ((anchor.y - pan.y) / prev) * z }));
    setZoom(z);
    // Out of range (e.g. the toolbar went past the maximum): show the real level
    if (z !== zoomProp) { reportedZoomRef.current = z; onZoomChange?.(z); }
  }, [zoomProp, canvasSize.width, canvasSize.height, onZoomChange]);

  // ─── Report the pan to the parent once it settles (saved apart from the content) ───
  const panReportedRef = useRef<FreehandPoint | null>(null);
  useEffect(() => {
    if (!onPanChange) return;
    // First run: nothing moved yet. A legacy pan (from the JSON) is reported so it gets saved.
    if (panReportedRef.current === null) {
      panReportedRef.current = panOffset;
      if (legacyPanRef.current) onPanChange(legacyPanRef.current);
      return;
    }
    if (isPanning) return; // reported when the drag ends
    const timer = window.setTimeout(() => {
      panReportedRef.current = panOffset;
      onPanChange(panOffset);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [panOffset, isPanning, onPanChange]);

  // ─── Wheel: pan, or zoom with Ctrl/⌘ (trackpad pinch arrives as Ctrl+wheel) ───
  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const rect = canvasRef.current?.getBoundingClientRect();
      const anchor = rect ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : { x: 0, y: 0 };
      // Proportional to the scroll amount: a trackpad pinch sends many small
      // deltas (smooth), a mouse wheel notch is capped so it doesn't jump.
      const delta = Math.max(-30, Math.min(30, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY));
      zoomAt(zoomRef.current * Math.exp(-delta / 120), anchor);
    } else {
      // Shift+wheel pans horizontally on mice without a horizontal wheel
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
      const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
      setPanOffset((prev) => ({ x: prev.x - dx, y: prev.y - dy }));
    }
  }, [zoomAt]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => container.removeEventListener("wheel", handleWheel);
  }, [handleWheel]);
  // A pending zoom report is dropped when the canvas goes away
  useEffect(() => () => {
    if (zoomReportTimeoutRef.current !== null) window.clearTimeout(zoomReportTimeoutRef.current);
  }, []);

  const [confirmClear, setConfirmClear] = useState(false);
  const handleClear = () => { setElements([]); emit([]); setSelectedIds(new Set()); setConfirmClear(false); };

  // ─── Cursor ───
  const getCursor = (): string => {
    if (isPanning) return "grabbing";
    if (mode === "resizing" && resizeHandle) return resizeCursor[resizeHandle];
    if (mode === "dragging") return "grabbing";
    if (activeTool === "hand") return "grab";
    if (activeTool === "select") return hoveredConnector ? "crosshair" : hoveredId ? "move" : "default";
    if (activeTool === "eraser") return "not-allowed";
    return "crosshair";
  };

  // ─── Tools config ───
  const tools: { id: FreehandTool; label: string; shortcut: string; svg: React.ReactNode }[] = [
    { id: "select", label: t("freehand.tools.select"), shortcut: "V", svg: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/><path d="M13 13l6 6"/></svg> },
    { id: "hand", label: t("freehand.tools.hand"), shortcut: "H", svg: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M8 13V5.5a1.5 1.5 0 013 0V12m0-6.5v-1a1.5 1.5 0 013 0v7m0-5.5a1.5 1.5 0 013 0V13m0-2a1.5 1.5 0 013 0v3a5 5 0 01-5 5h-1a5 5 0 01-4-2l-3-4"/></svg> },
    { id: "rectangle", label: t("freehand.tools.rectangle"), shortcut: "R", svg: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/></svg> },
    { id: "diamond", label: t("freehand.tools.diamond"), shortcut: "D", svg: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2l10 10-10 10L2 12z"/></svg> },
    { id: "ellipse", label: t("freehand.tools.ellipse"), shortcut: "O", svg: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><ellipse cx="12" cy="12" rx="10" ry="8"/></svg> },
    { id: "arrow", label: t("freehand.tools.arrow"), shortcut: "A", svg: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg> },
    { id: "line", label: t("freehand.tools.line"), shortcut: "L", svg: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 20L20 4"/></svg> },
    { id: "text", label: t("freehand.tools.text"), shortcut: "T", svg: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7V4h16v3M9 20h6M12 4v16"/></svg> },
    { id: "sticky", label: t("freehand.tools.sticky"), shortcut: "N", svg: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16v10l-6 6H4z"/><path d="M14 20v-6h6"/></svg> },
    { id: "freehand", label: t("freehand.tools.freehand"), shortcut: "P", svg: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg> },
    { id: "eraser", label: t("freehand.tools.eraser"), shortcut: "E", svg: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 20H7L3 16c-.8-.8-.8-2 0-2.8L14.8 1.4c.8-.8 2-.8 2.8 0l5 5c.8.8.8 2 0 2.8L11 20"/><path d="M6 11l7 7"/></svg> },
  ];

  // Small style buttons used in the context panel
  const iconBtnCls = "w-6 h-6 flex items-center justify-center rounded-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800";
  const iconBtnActiveCls = "w-6 h-6 flex items-center justify-center rounded-sm bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300";

  // ─── Render ───
  return (
    <div className="flex flex-col h-full bg-gray-50 dark:bg-gray-950 relative">
      {/* Toolbar — hidden in read-only mode */}
      {!readOnly && (
      <div className="flex items-center gap-1 px-3 py-2 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 shrink-0">
        <div className="flex items-center gap-0.5">
          <button onClick={undo} disabled={!canUndo} title={`${t("freehand.undo")} (${shortcutLabel("Z")})`} aria-label={t("freehand.undo")}
            className="w-8 h-8 flex items-center justify-center rounded-md text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent">
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3"/></svg>
          </button>
          <button onClick={redo} disabled={!canRedo} title={`${t("freehand.redo")} (${shortcutLabel("Z", true)})`} aria-label={t("freehand.redo")}
            className="w-8 h-8 flex items-center justify-center rounded-md text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent">
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 15l6-6m0 0l-6-6m6 6H9a6 6 0 000 12h3"/></svg>
          </button>
          <div className="h-5 w-px bg-gray-200 dark:bg-gray-800 mx-0.5" />
        </div>
        <div className="flex items-center gap-0.5">
          {tools.map((tool) => (
            <button key={tool.id} onClick={() => chooseTool(tool.id)}
              className={`w-8 h-8 flex items-center justify-center rounded-md transition-colors ${activeTool === tool.id ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300" : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"}`}
              title={`${tool.label} (${tool.shortcut})`} aria-label={tool.label}>{tool.svg}</button>
          ))}
        </div>
        {canInsertImages && (
          <>
            <div className="h-5 w-px bg-gray-200 dark:bg-gray-800 mx-0.5" />
            <button onClick={() => imageInputRef.current?.click()} title={t("freehand.tools.image")} aria-label={t("freehand.tools.image")}
              className="w-8 h-8 flex items-center justify-center rounded-md text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
            </button>
            <input ref={imageInputRef} type="file" accept={INSERTABLE_IMAGE_TYPES.join(",")} multiple className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length > 0) void insertImages(files, viewCenter());
              }} />
          </>
        )}
        <div className="flex-1" />
        {uploadingImages > 0 && <span role="status" className="text-xs text-purple-600 dark:text-purple-400 mr-2">{t("freehand.imageUploading")}</span>}
        <button onClick={() => setConfirmClear(true)} disabled={elements.length === 0} className="disabled:opacity-40 px-2 py-1 text-xs text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-md" aria-label={t("freehand.clearAll")}>{t("freehand.clearAll")}</button>
        <span className="text-xs text-gray-400 dark:text-gray-500 ml-2">{elements.length} {t("freehand.elements")}</span>
      </div>
      )}

      {/* Context panel — appears next to the selection (Excalidraw-style) */}
      {/* Hidden while a gesture is in progress (drawing, dragging, resizing…) so it never covers the work */}
      {!readOnly && selectedIds.size > 0 && mode === "idle" && (() => {
        let bminX = Infinity, bminY = Infinity, bmaxX = -Infinity, bmaxY = -Infinity;
        for (const el of elements) {
          if (!selectedIds.has(el.id)) continue;
          bminX = Math.min(bminX, el.x); bminY = Math.min(bminY, el.y);
          bmaxX = Math.max(bmaxX, el.x + el.width); bmaxY = Math.max(bmaxY, el.y + el.height);
        }
        const sx = bminX * zoom + panOffset.x;
        const sy = bminY * zoom + panOffset.y;
        const sh = (bmaxY - bminY) * zoom;
        const sw = (bmaxX - bminX) * zoom;
        const single = selectedIds.size === 1 ? elements.find((el) => selectedIds.has(el.id)) : undefined;
        const isArrowLine = !!single && (single.type === "arrow" || single.type === "line");
        const isTextEl = !!single && single.type === "text";
        const isRect = !!single && single.type === "rectangle";
        const selectedEls = elements.filter((el) => selectedIds.has(el.id));
        // Notes only have a paper colour and a font: no stroke, sketch style, fill pattern or width
        const allSticky = selectedEls.length > 0 && selectedEls.every((el) => el.type === "sticky");
        // Images have no style of their own: only lock, layers, alignment and delete
        const allImages = selectedEls.length > 0 && selectedEls.every((el) => el.type === "image");
        const allShapes = selectedEls.every((el) => isShape(el));
        const showFill = allShapes && selectedIds.size > 0 && !allSticky;
        const showWidth = !(selectedIds.size === 1 && isTextEl) && !allSticky && !selectedEls.every((el) => el.type === "image");
        const PANEL_W = 232;
        // Place the panel to the RIGHT of the selection (or LEFT if there's no room),
        // so it never overlaps the element being edited
        // Clear of the connector dots (and their hover ring) on that side
        const gap = (single && canBind(single) ? CONNECTOR_OFFSET * zoom + 8 : 0) + 12;
        let left = sx + sw + gap;
        if (left + PANEL_W > canvasSize.width - 10) left = sx - PANEL_W - gap;
        left = Math.min(Math.max(left, 10), Math.max(10, canvasSize.width - PANEL_W - 10));
        // Vertically centered on the selection; clamped to the viewport (max-h-[70vh] prevents overflow)
        const EST_H = 280;
        let top = sy + sh / 2 - EST_H / 2;
        top = Math.min(Math.max(top, 10), Math.max(10, canvasSize.height - EST_H - 10));

        const allSelectedLocked = elements.some((el) => selectedIds.has(el.id)) && elements.filter((el) => selectedIds.has(el.id)).every((el) => el.locked);
        const alignActions: { id: string; label: string; run: () => void; svg: React.ReactNode }[] = [
          { id: "al", label: t("freehand.alignLeft"), run: () => alignSelected("x", "min"), svg: <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h10M4 18h13"/></svg> },
          { id: "ach", label: t("freehand.alignCenterH"), run: () => alignSelected("x", "center"), svg: <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M7 12h10M4 18h16"/></svg> },
          { id: "ar", label: t("freehand.alignRight"), run: () => alignSelected("x", "max"), svg: <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M10 12h10M7 18h13"/></svg> },
          { id: "at", label: t("freehand.alignTop"), run: () => alignSelected("y", "min"), svg: <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 5h16M10 5v15M16 5v10"/></svg> },
          { id: "am", label: t("freehand.alignMiddle"), run: () => alignSelected("y", "center"), svg: <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12h16M8 4v16M16 8v8"/></svg> },
          { id: "ab", label: t("freehand.alignBottom"), run: () => alignSelected("y", "max"), svg: <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 19h16M10 4v15M16 9v10"/></svg> },
          { id: "dh", label: t("freehand.distributeH"), run: () => distributeSelected("x"), svg: <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 7v10M12 4v16M19 7v10"/></svg> },
          { id: "dv", label: t("freehand.distributeV"), run: () => distributeSelected("y"), svg: <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M7 5h10M4 12h16M7 19h10"/></svg> },
        ];

        return (
        <div className="absolute z-30 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg p-3 max-h-[70vh] overflow-y-auto" style={{ top, left, width: PANEL_W }}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
              {selectedIds.size > 1 ? `${selectedIds.size} ${t("freehand.elementsSelected")}` : t("freehand.style")}
            </span>
            <button onClick={handleDelete} disabled={allSelectedLocked} className="disabled:opacity-40 disabled:cursor-not-allowed text-xs text-red-600 hover:text-red-700 dark:text-red-400" aria-label={t("common.delete")}>{t("common.delete")}</button>
          </div>

          {/* Lock / unlock */}
          {(() => {
            const selected = elements.filter((el) => selectedIds.has(el.id));
            const allLocked = selected.length > 0 && selected.every((el) => el.locked);
            return (
              <button onClick={toggleLockSelected} aria-pressed={allLocked} title={`${allLocked ? t("freehand.unlock") : t("freehand.lock")} (${shortcutLabel("L", true)})`}
                className={`mb-2 w-full flex items-center gap-2 px-2 py-1 text-xs rounded-sm ${allLocked ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300" : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"}`}>
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d={allLocked ? "M8 11V7a4 4 0 018 0v4" : "M8 11V7a4 4 0 017.5-2"}/></svg>
                {allLocked ? t("freehand.unlock") : t("freehand.lock")}
              </button>
            );
          })()}

          {/* Convert just this part of the sketch into a diagram */}
          {onConvertSelection && (
            <button onClick={() => onConvertSelection([...selectedIds])} title={t("freehand.convertSelectionHint")}
              className="mb-2 w-full flex items-center gap-2 px-2 py-1 text-xs rounded-sm text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-900/30">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg>
              {t("freehand.convertSelection")}
            </button>
          )}

          {/* Locked selection: every editing control below is inert until unlocked */}
          <fieldset disabled={allSelectedLocked} className={allSelectedLocked ? "opacity-40 pointer-events-none" : ""} aria-disabled={allSelectedLocked}>

          {/* Alignment & distribution (2+ selected) */}
          {selectedIds.size >= 2 && (
            <div className="mb-2 pb-2 border-b border-gray-100 dark:border-gray-800">
              <div className="flex gap-1">
                {alignActions.map((a) => (
                  <button key={a.id} onClick={a.run} title={a.label} aria-label={a.label} className={iconBtnCls}>{a.svg}</button>
                ))}
              </div>
            </div>
          )}

          {/* Group / ungroup */}
          {(selectedIds.size >= 2 || allSameGroup) && (
            <div className="mb-2 pb-2 border-b border-gray-100 dark:border-gray-800">
              {allSameGroup ? (
                <button onClick={ungroupSelected} title={t("freehand.ungroup")} className="w-full flex items-center gap-2 px-2 py-1 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-sm">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 17h7M17 14v7"/></svg>
                  {t("freehand.ungroup")}
                </button>
              ) : (
                <button onClick={groupSelected} title={t("freehand.group")} className="w-full flex items-center gap-2 px-2 py-1 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-sm">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><path d="M8 10v1a3 3 0 003 3h3M16 8v-1a3 3 0 00-3-3h-3"/></svg>
                  {t("freehand.group")}
                </button>
              )}
            </div>
          )}

          {/* Sticky note colour */}
          {allSticky && (
            <div className="mb-2">
              <span className="text-xs text-gray-500 dark:text-gray-400 block mb-1">{t("freehand.noteColor")}</span>
              <div className="flex flex-wrap gap-1">
                {STICKY_COLORS.map((c) => (
                  <button key={c} onClick={() => { setStickyColor(c); updateStyle("fillColor", c); }}
                    className={`w-5 h-5 rounded-sm border-2 ${(single ? single.fillColor : stickyColor) === c ? "border-purple-500 scale-110" : "border-gray-300 dark:border-gray-700"}`}
                    style={{ backgroundColor: c }} aria-label={c} />
                ))}
              </div>
            </div>
          )}

          {/* Stroke / text color */}
          {!allSticky && !allImages && (
          <div className="mb-2">
            <span className="text-xs text-gray-500 dark:text-gray-400 block mb-1">{isTextEl ? t("freehand.textColor") : t("freehand.stroke")}</span>
            <div className="flex flex-wrap gap-1">
              {FREEHAND_COLORS.map((c) => (
                <button key={c} onClick={() => onStrokeColor(c)}
                  className={`w-5 h-5 rounded-full border-2 ${strokeColor === c ? "border-purple-500 scale-110" : "border-gray-300 dark:border-gray-700"}`}
                  style={{ backgroundColor: c }} aria-label={c} />
              ))}
            </div>
          </div>
          )}

          {/* Hand-drawn stroke style (everything but text and notes) */}
          {!(selectedIds.size === 1 && isTextEl) && !allSticky && !allImages && (
            <div className="mb-2">
              <span className="text-xs text-gray-500 dark:text-gray-400 block mb-1">{t("freehand.sketchStyle")}</span>
              <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={t("freehand.sketchStyle")}>
                {([["clean", undefined], ["architect", 0], ["artist", 1], ["cartoonist", 2]] as const).map(([key, value]) => {
                  const active = single ? single.roughness === value : false;
                  const label = t(`freehand.sketch${key.charAt(0).toUpperCase()}${key.slice(1)}`);
                  return (
                    <button key={key} onClick={() => onSketchStyle(value)} role="radio" aria-checked={active} title={label}
                      className={`px-2 h-6 rounded-sm text-[11px] ${active ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300" : "text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"}`}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Fill (shapes only) */}
          {showFill && (
            <div className="mb-2">
              <span className="text-xs text-gray-500 dark:text-gray-400 block mb-1">{t("freehand.fill")}</span>
              <div className="flex flex-wrap gap-1">
                <button onClick={() => onFillColor("transparent")}
                  className={`w-5 h-5 rounded-full border-2 ${fillColor === "transparent" ? "border-purple-500 scale-110" : "border-gray-300 dark:border-gray-700"}`}
                  style={{ background: "repeating-conic-gradient(#ccc 0% 25%, transparent 0% 50%) 50% / 8px 8px" }} aria-label={t("freehand.noFill")} />
                {FREEHAND_COLORS.slice(0, 7).map((c) => (
                  <button key={c} onClick={() => onFillColor(c)}
                    className={`w-5 h-5 rounded-full border-2 ${fillColor === c ? "border-purple-500 scale-110" : "border-gray-300 dark:border-gray-700"}`}
                    style={{ backgroundColor: c }} aria-label={c} />
                ))}
              </div>
            </div>
          )}

          {/* Fill pattern (sketchy, filled shapes) */}
          {showFill && fillColor !== "transparent" && !!single && single.roughness !== undefined && (
            <div className="mb-2">
              <span className="text-xs text-gray-500 dark:text-gray-400 block mb-1">{t("freehand.fillStyle")}</span>
              <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={t("freehand.fillStyle")}>
                {([["solid", "fillSolid"], ["hachure", "fillHachure"], ["cross-hatch", "fillCrossHatch"]] as const).map(([value, key]) => {
                  const active = (single.fillStyle ?? "hachure") === value;
                  return (
                    <button key={value} onClick={() => onFillStyle(value)} role="radio" aria-checked={active}
                      className={`px-2 h-6 rounded-sm text-[11px] ${active ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300" : "text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"}`}>
                      {t(`freehand.${key}`)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Font (text elements and labelled shapes) */}
          {!!single && (isTextEl || single.type === "sticky" || !!single.text) && (
            <div className="mb-2">
              <span className="text-xs text-gray-500 dark:text-gray-400 block mb-1">{t("freehand.font")}</span>
              <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={t("freehand.font")}>
                {(Object.keys(FREEHAND_FONT_FAMILIES) as FreehandFontFamily[]).map((family) => {
                  const active = (single.fontFamily ?? "sans-serif") === family || (!single.fontFamily && family === "sans-serif");
                  const label = t(family === "hand" ? "freehand.fontHand" : family === "monospace" ? "freehand.fontMono" : "freehand.fontSans");
                  return (
                    <button key={family} onClick={() => onFontFamily(family)} role="radio" aria-checked={active} title={label}
                      style={{ fontFamily: FREEHAND_FONT_FAMILIES[family] }}
                      className={`px-2 h-6 rounded-sm text-[11px] ${active ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300" : "text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"}`}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Width (not for text) */}
          {showWidth && (
            <div className="mb-2">
              <span className="text-xs text-gray-500 dark:text-gray-400 block mb-1">{t("freehand.width")}</span>
              <div className="flex gap-1">
                {FREEHAND_STROKE_WIDTHS.map((w) => (
                  <button key={w} onClick={() => onStrokeWidth(w)}
                    className={`w-7 h-6 flex items-center justify-center rounded-sm text-xs ${strokeWidth === w ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300" : "text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"}`}
                    aria-label={`${w}px`}>{w}</button>
                ))}
              </div>
            </div>
          )}

          {/* Arrow / line options */}
          {isArrowLine && (
            <div className="mb-2">
              <div className="flex gap-1">
                <button onClick={() => toggleArrowProp("dashed")} title={t("freehand.dashed")} aria-label={t("freehand.dashed")}
                  className={single.dashed ? iconBtnActiveCls : iconBtnCls}>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 12h5M10 12h5M18 12h4"/></svg>
                </button>
                <button onClick={() => toggleArrowProp("startArrowhead")} title={t("freehand.arrowStart")} aria-label={t("freehand.arrowStart")}
                  className={single.startArrowhead ? iconBtnActiveCls : iconBtnCls}>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 12H6M13 5l-7 7 7 7"/></svg>
                </button>
                <button onClick={() => toggleArrowProp("endArrowhead")} title={t("freehand.arrowEnd")} aria-label={t("freehand.arrowEnd")}
                  className={(single.type === "arrow" ? single.endArrowhead !== false : single.endArrowhead) ? iconBtnActiveCls : iconBtnCls}>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12h14M11 5l7 7-7 7"/></svg>
                </button>
              </div>
            </div>
          )}

          {/* Rectangle border radius */}
          {isRect && (
            <div className="mb-2">
              <span className="text-xs text-gray-500 dark:text-gray-400 block mb-1">{t("freehand.borderRadius")}: {single.borderRadius || 0}px</span>
              <input type="range" min={0} max={32} value={single.borderRadius || 0} onChange={(e) => onBorderRadius(Number(e.target.value))} className="w-full accent-purple-600" />
            </div>
          )}

          {/* Text font size */}
          {isTextEl && (
            <div>
              <span className="text-xs text-gray-500 dark:text-gray-400 block mb-1">{t("freehand.fontSize")}: {single.fontSize || 16}px</span>
              <input type="range" min={10} max={36} value={single.fontSize || 16} onChange={(e) => onFontSize(Number(e.target.value))} className="w-full accent-purple-600" />
            </div>
          )}
          </fieldset>
        </div>
        );
      })()}

      {/* Canvas */}
      <div ref={containerRef} className="flex-1 overflow-hidden relative" style={{ cursor: getCursor() }} onMouseEnter={() => { pointerOverCanvasRef.current = true; }}
        onDragOver={(e) => { if (canInsertImages && e.dataTransfer.types.includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
        onDrop={(e) => {
          if (!canInsertImages) return;
          const files = Array.from(e.dataTransfer.files);
          if (files.length === 0) return;
          e.preventDefault();
          void insertImages(files, toWorld(e.clientX, e.clientY));
        }}>
        {notice && (
          <div role="status" className="absolute bottom-3 left-1/2 -translate-x-1/2 z-40 max-w-sm px-3 py-2 text-xs rounded-md shadow-lg bg-gray-900 text-white dark:bg-gray-800">
            {notice}
          </div>
        )}
        <canvas ref={canvasRef}
          width={canvasSize.width * dpr} height={canvasSize.height * dpr}
          style={{ width: canvasSize.width, height: canvasSize.height, touchAction: "none" }}
          className="absolute inset-0"
          onPointerDown={onCanvasPointerDown} onPointerMove={onCanvasPointerMove}
          onPointerUp={onCanvasPointerUp} onPointerCancel={onCanvasPointerCancel}
          // Touch double taps are handled in onCanvasPointerDown
          onDoubleClick={(e) => { if (lastPointerTypeRef.current !== "touch") handleDoubleClick(e); }}
          onContextMenu={handleContextMenu}
          // Gestures in progress keep their pointer capture (they end on pointerup); only the hover is cleared
          onPointerLeave={() => { if (modeRef.current === "idle") setHoveredId(null); pointerOverCanvasRef.current = false; }}
        />
        {/* Inline text editor overlay */}
        {editingId && (() => {
          const el = elements.find((e) => e.id === editingId);
          if (!el) return null;
          const isTextType = el.type === "text";
          // Shapes and notes: the editor wraps inside the label box, at the size the label will have
          const layout = isShape(el) ? labelLayout(el, editingText) : null;
          const fs = layout ? layout.fontSize : el.fontSize || 16;
          const lines = layout ? Math.max(1, layout.lines.length) : Math.max(1, editingText.split("\n").length);
          const textW = layout ? labelBox(el).width : Math.max(20, measureTextWidth(editingText || " ", fs, el.fontFamily) + 12);
          const textH = lines * fs * TEXT_LINE_HEIGHT + 4;
          // Standalone text auto-sizes; shapes keep their box and center the editor inside it
          const boxW = isTextType ? textW : el.width;
          const boxH = isTextType ? textH : el.height;
          return (
            <div
              className="absolute flex items-center justify-center"
              style={{
                left: el.x * zoom + panOffset.x, top: el.y * zoom + panOffset.y, width: boxW * zoom, height: boxH * zoom, pointerEvents: "none",
                transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
              }}
            >
              <textarea
                autoFocus
                value={editingText}
                wrap={layout ? "soft" : "off"}
                onChange={(e) => {
                  const val = e.target.value;
                  setEditingText(val);
                  // Only standalone text elements auto-size; shapes keep their real size
                  if (el.type === "text") {
                    const linesN = val.split("\n").length;
                    const w = Math.max(20, measureTextWidth(val, fs, el.fontFamily) + 12);
                    setElements(elements.map((x) => (x.id === el.id ? { ...x, width: w, height: linesN * fs * 1.25 + 4 } : x)));
                  }
                }}
                onBlur={commitTextEdit}
                onKeyDown={(e) => {
                  // Stop here: the canvas shortcuts listen on window, and React may already have
                  // re-subscribed them (editing ended) before this event bubbles there, so the
                  // same Enter would reopen the editor.
                  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); commitTextEdit(); }
                  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelTextEdit(); }
                }}
                rows={lines}
                className="bg-transparent text-center font-medium border-none outline-hidden resize-none overflow-hidden pointer-events-auto"
                style={{ color: el.strokeColor || "#1e1e1e", fontSize: fs * zoom, fontFamily: fontStackFor(el.fontFamily), lineHeight: TEXT_LINE_HEIGHT, width: textW * zoom, height: Math.min(textH, isTextType ? textH : el.height) * zoom }}
              />
            </div>
          );
        })()}

        {/* Context Menu */}
        {contextMenu && selectedIds.size > 0 && (
          <div
            className="absolute z-50 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-xl py-1 w-44"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            <button onClick={() => { writeClipboard(selectionForClipboard(false)); setContextMenu(null); }} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
              {t("common.copy")}<span className="ml-auto text-[10px] text-gray-400">{shortcutLabel("C")}</span>
            </button>
            <button onClick={() => { writeClipboard(selectionForClipboard(true)); handleDelete(); setContextMenu(null); }} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M6 3v2M18 3v2M6 19v2M18 19v2M3 6h2M3 18h2M19 6h2M19 18h2"/><rect x="7" y="7" width="10" height="10" rx="1"/></svg>
              {t("common.cut")}<span className="ml-auto text-[10px] text-gray-400">{shortcutLabel("X")}</span>
            </button>
            <button onClick={() => { duplicateSelected(); setContextMenu(null); }} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/></svg>
              {t("freehand.duplicate")}
            </button>
            {onConvertSelection && (
              <button onClick={() => { onConvertSelection([...selectedIds]); setContextMenu(null); }} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2" aria-hidden="true"><path d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg>
                {t("freehand.convertSelection")}
              </button>
            )}
            <button onClick={() => { toggleLockSelected(); setContextMenu(null); }} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>
              {elements.filter((el) => selectedIds.has(el.id)).every((el) => el.locked) ? t("freehand.unlock") : t("freehand.lock")}<span className="ml-auto text-[10px] text-gray-400">{shortcutLabel("L", true)}</span>
            </button>
            <div className="h-px bg-gray-200 dark:bg-gray-800 my-1" />
            <button onClick={() => { bringToFront(); setContextMenu(null); }} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M5 11l7-7 7 7M5 19l7-7 7 7"/></svg>
              {t("freehand.bringToFront")}
            </button>
            <button onClick={() => { bringForward(); setContextMenu(null); }} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
              {t("freehand.bringForward")}
            </button>
            <button onClick={() => { sendBackward(); setContextMenu(null); }} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M12 5v14M5 12l7 7 7-7"/></svg>
              {t("freehand.sendBackward")}
            </button>
            <button onClick={() => { sendToBack(); setContextMenu(null); }} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M5 13l7 7 7-7M5 5l7 7 7-7"/></svg>
              {t("freehand.sendToBack")}
            </button>
            <div className="h-px bg-gray-200 dark:bg-gray-800 my-1" />
            <button onClick={() => { handleDelete(); setContextMenu(null); }} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>
              {t("common.delete")}<span className="ml-auto text-[10px] text-gray-400">Del</span>
            </button>
          </div>
        )}
      </div>
      <ConfirmModal
        isOpen={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={handleClear}
        title={t("freehand.clearAllConfirmTitle")}
        message={t("freehand.clearAllConfirmMessage")}
        confirmText={t("freehand.clearAll")}
        isDangerous
      />
    </div>
  );
}
