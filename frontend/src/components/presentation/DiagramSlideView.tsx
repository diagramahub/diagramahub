import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import apiService from '../../services/api';
import type { Diagram } from '../../types/project';
import { sanitizeSvg, escapeHtml } from '../../utils/sanitize';
import { fitSvgToContainer } from '../../utils/fitSvg';
import FreehandCanvas from '../FreehandCanvas';
import { loadSlideRender, peekSlideRender, type SlideRender } from './slideRenderCache';

export type SlideView = { zoom: number; x: number; y: number };

/** What an overlay (the presenter's ink) needs to follow the diagram. */
export interface SlideOverlayContext {
  /** The rendered diagram (its <svg>), or null for sketches and errors. */
  anchor: () => Element | null;
  /** Changes every time the diagram is rendered again. */
  layoutKey: number;
  zoom: number;
}

interface DiagramSlideViewProps {
  diagram: Diagram;
  /** Zoom over the fitted diagram (1 = fit) and pan offset in px. Text diagrams only. */
  view: SlideView;
  onPan: (x: number, y: number) => void;
  /** Drawn over the diagram, inside the zoomed area so it zooms and pans along. */
  renderOverlay?: (context: SlideOverlayContext) => React.ReactNode;
}

/**
 * One diagram on the white canvas. Text diagrams are rendered once per
 * version (see slideRenderCache) and fitted to the slide; zoom is a CSS
 * transform over the fitted SVG, panned by dragging. Sketches use the
 * read-only canvas, which pans by itself.
 */
export default function DiagramSlideView({ diagram, view, onPan, renderOverlay }: DiagramSlideViewProps) {
  const { t } = useTranslation();
  const slideRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; panX: number; panY: number } | null>(null);
  const isFreehand = diagram.diagram_type === 'freehand';
  const [layoutKey, setLayoutKey] = useState(0);
  const anchor = useCallback(() => slideRef.current?.querySelector('svg') ?? null, []);

  useEffect(() => {
    if (isFreehand) return;
    const el = slideRef.current;
    if (!el) return;
    let cancelled = false;
    const show = (result: SlideRender) => {
      if (cancelled || !slideRef.current) return;
      slideRef.current.innerHTML =
        'svg' in result
          ? sanitizeSvg(result.svg)
          : `<p class="p-4 text-center text-amber-600">⚠️ ${escapeHtml(result.error)}</p>`;
      fitSvgToContainer(slideRef.current);
      setLayoutKey((k) => k + 1);
    };
    const cached = peekSlideRender(diagram);
    if (cached) {
      show(cached);
    } else {
      el.innerHTML = '';
      loadSlideRender(diagram)
        .then(show)
        .catch(() => {
          if (!cancelled && slideRef.current) {
            slideRef.current.innerHTML = `<p class="p-4 text-center text-red-500">${escapeHtml(t('diagram.render.error'))}</p>`;
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [diagram, isFreehand, t]);

  if (isFreehand) {
    return (
      <div className="relative w-full h-full bg-white rounded-xl overflow-hidden">
        <FreehandCanvas
          key={diagram.id}
          initialState={diagram.content}
          readOnly
          imageStore={{ load: (fileId) => apiService.getDiagramFile(diagram.id, fileId) }}
        />
        {renderOverlay?.({ anchor: () => null, layoutKey: 0, zoom: 1 })}
      </div>
    );
  }

  const zoomed = view.zoom !== 1;

  const onPointerDown = (e: React.PointerEvent) => {
    if (!zoomed || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, panX: view.x, panY: view.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    onPan(drag.panX + e.clientX - drag.startX, drag.panY + e.clientY - drag.startY);
  };
  const endDrag = (e: React.PointerEvent) => {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  return (
    // Diagram canvases stay light, as in the editor.
    <div
      className={`w-full h-full bg-white rounded-xl overflow-hidden ${zoomed ? 'cursor-grab active:cursor-grabbing touch-none' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div
        className="relative w-full h-full origin-center"
        style={zoomed ? { transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` } : undefined}
      >
        <div ref={slideRef} role="img" aria-label={diagram.title} className="w-full h-full flex items-center justify-center p-6" />
        {renderOverlay?.({ anchor, layoutKey, zoom: view.zoom })}
      </div>
    </div>
  );
}
