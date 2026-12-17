import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ERASER_PX,
  HIGHLIGHTER_PX,
  MIN_POINT_GAP_PX,
  contentFrame,
  eraseAt,
  fromInk,
  inkPath,
  toInk,
  type InkFrame,
  type InkPoint,
  type InkStroke,
  type InkTool,
} from '../../utils/presentationInk';

interface InkLayerProps {
  strokes: InkStroke[];
  tool: InkTool;
  color: string;
  /** Pen width in screen px. */
  penWidth: number;
  /** CSS scale applied to the layer's parent (presentation zoom); 1 when none. */
  zoom?: number;
  /** Element the ink is anchored to (the diagram's <svg>); the layer itself when absent. */
  anchor?: () => Element | null;
  /** Changes when the anchor is re-rendered, so the layer measures it again. */
  layoutKey?: unknown;
  onChange: (strokes: InkStroke[]) => void;
  label: string;
}

const LASER_TRAIL_MS = 500;
const LASER_COLOR = '#ef4444';

type TrailPoint = { x: number; y: number; t: number };

let strokeSeq = 0;
const newStrokeId = () => `${Date.now().toString(36)}-${(strokeSeq++).toString(36)}`;

function sameFrame(a: InkFrame, b: InkFrame) {
  return Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.width - b.width) < 0.5;
}

/**
 * Transparent layer over a slide where the presenter draws. With the cursor
 * tool it lets every pointer event through (pan, clicks); with a drawing tool
 * it takes them, so dragging draws instead of panning or swiping.
 */
export default function InkLayer({
  strokes,
  tool,
  color,
  penWidth,
  zoom = 1,
  anchor,
  layoutKey,
  onChange,
  label,
}: InkLayerProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const pointerRef = useRef<number | null>(null);
  const [frame, setFrame] = useState<InkFrame | null>(null);
  const [draft, setDraft] = useState<InkStroke | null>(null);
  const [erasing, setErasing] = useState<InkStroke[] | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [trail, setTrail] = useState<TrailPoint[]>([]);
  const active = tool !== 'cursor';

  const measure = useCallback((): InkFrame | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const box = svg.getBoundingClientRect();
    if (!box.width || !box.height) return null;
    const el = anchor?.() ?? null;
    let next: InkFrame = { left: 0, top: 0, width: box.width / zoom };
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const local = {
          left: (r.left - box.left) / zoom,
          top: (r.top - box.top) / zoom,
          width: r.width / zoom,
          height: r.height / zoom,
        };
        const vb = el instanceof SVGSVGElement ? el.viewBox.baseVal : null;
        next = vb && vb.width > 0 ? contentFrame(local, vb.width, vb.height) : local;
      }
    }
    setFrame((prev) => (prev && sameFrame(prev, next) ? prev : next));
    return next;
  }, [anchor, zoom]);

  useLayoutEffect(() => {
    measure();
  }, [measure, layoutKey]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(svg);
    return () => observer.disconnect();
  }, [measure]);

  // Leaving a drawing tool drops whatever was half done.
  useEffect(() => {
    if (active) return;
    pointerRef.current = null;
    setDraft(null);
    setErasing(null);
    setHover(null);
    setTrail([]);
  }, [active]);

  // The laser trail fades out frame by frame.
  useEffect(() => {
    if (trail.length === 0) return;
    const id = requestAnimationFrame(() => {
      const now = performance.now();
      setTrail((points) => points.filter((p) => now - p.t < LASER_TRAIL_MS));
    });
    return () => cancelAnimationFrame(id);
  }, [trail]);

  const localPoint = (clientX: number, clientY: number) => {
    const box = svgRef.current!.getBoundingClientRect();
    return { x: (clientX - box.left) / zoom, y: (clientY - box.top) / zoom };
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!active || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // Keep the slide from panning or swiping underneath.
    e.stopPropagation();
    e.preventDefault();
    const f = measure();
    if (!f) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerRef.current = e.pointerId;
    const { x, y } = localPoint(e.clientX, e.clientY);
    const point = toInk(f, x, y);
    if (tool === 'pen' || tool === 'highlighter') {
      const px = tool === 'highlighter' ? HIGHLIGHTER_PX : penWidth;
      setDraft({ id: newStrokeId(), tool, color, width: px / zoom / f.width, points: [point] });
    } else if (tool === 'eraser') {
      setErasing(eraseAt(strokes, point, ERASER_PX / zoom / f.width));
    }
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!active) return;
    const { x, y } = localPoint(e.clientX, e.clientY);
    setHover({ x, y });
    if (tool === 'laser') {
      const now = performance.now();
      setTrail((points) => [...points.filter((p) => now - p.t < LASER_TRAIL_MS), { x, y, t: now }]);
      return;
    }
    if (pointerRef.current !== e.pointerId || !frame) return;
    // Fast strokes deliver several positions per event.
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const positions = events.length > 0 ? events.map((ev) => localPoint(ev.clientX, ev.clientY)) : [{ x, y }];
    if (tool === 'eraser') {
      setErasing((prev) =>
        positions.reduce((acc, p) => eraseAt(acc, toInk(frame, p.x, p.y), ERASER_PX / zoom / frame.width), prev ?? strokes),
      );
      return;
    }
    setDraft((prev) => {
      if (!prev) return prev;
      const points = [...prev.points];
      const minGap = MIN_POINT_GAP_PX / zoom / frame.width;
      for (const p of positions) {
        const next = toInk(frame, p.x, p.y);
        const last = points[points.length - 1];
        if (Math.hypot(next[0] - last[0], next[1] - last[1]) >= minGap) points.push(next);
      }
      return points.length === prev.points.length ? prev : { ...prev, points };
    });
  };

  const finish = (e: React.PointerEvent<SVGSVGElement>) => {
    if (pointerRef.current !== e.pointerId) return;
    pointerRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (draft) onChange([...strokes, draft]);
    if (erasing && erasing !== strokes) onChange(erasing);
    setDraft(null);
    setErasing(null);
  };

  const visible = erasing ?? strokes;
  const toPx = (p: InkPoint) => (frame ? fromInk(frame, p) : p);
  const renderStroke = (stroke: InkStroke) => (
    <path
      key={stroke.id}
      d={inkPath(stroke.points.map(toPx))}
      fill="none"
      stroke={stroke.color}
      strokeWidth={frame ? stroke.width * frame.width : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeOpacity={stroke.tool === 'highlighter' ? 0.4 : 1}
    />
  );

  const cursor = tool === 'pen' || tool === 'highlighter' ? 'crosshair' : 'none';

  return (
    <svg
      ref={svgRef}
      aria-label={label}
      role="img"
      className="absolute inset-0 w-full h-full overflow-visible"
      style={{ pointerEvents: active ? 'auto' : 'none', touchAction: active ? 'none' : undefined, cursor: active ? cursor : undefined }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onPointerLeave={() => setHover(null)}
    >
      {frame && visible.map(renderStroke)}
      {frame && draft && renderStroke(draft)}
      {tool === 'laser' &&
        trail.slice(1).map((p, i) => {
          const prev = trail[i];
          // Older segments fade; the newest one is the most opaque.
          const age = (trail[trail.length - 1].t - p.t) / LASER_TRAIL_MS;
          return (
            <line
              key={p.t}
              x1={prev.x}
              y1={prev.y}
              x2={p.x}
              y2={p.y}
              stroke={LASER_COLOR}
              strokeWidth={6 / zoom}
              strokeLinecap="round"
              strokeOpacity={Math.max(0, 0.7 * (1 - age))}
            />
          );
        })}
      {tool === 'laser' && hover && (
        <circle cx={hover.x} cy={hover.y} r={7 / zoom} fill={LASER_COLOR} stroke="#fff" strokeOpacity={0.8} strokeWidth={2 / zoom} />
      )}
      {tool === 'eraser' && hover && (
        <circle
          cx={hover.x}
          cy={hover.y}
          r={ERASER_PX / zoom}
          fill="rgba(255,255,255,0.35)"
          stroke="#6b7280"
          strokeWidth={1.5 / zoom}
          strokeDasharray={`${3 / zoom} ${3 / zoom}`}
        />
      )}
    </svg>
  );
}
