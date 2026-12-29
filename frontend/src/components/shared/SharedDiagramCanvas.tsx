import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { renderDiagram } from '../../utils/diagramRenderer';
import { sanitizeSvg } from '../../utils/sanitize';
import { renderErrorHtml } from '../../utils/renderErrorHtml';
import { fitView, wheelZoomFactor, zoomView, type DiagramView, type Size } from '../../utils/diagramView';
import { useNonPassiveWheel } from '../../hooks/useNonPassiveWheel';
import { ZoomControls } from './ZoomControls';

interface SharedDiagramCanvasProps {
  content: string;
  diagramType: string;
  title: string;
}

type Gesture =
  | { kind: 'pan'; x: number; y: number; view: DiagramView }
  | { kind: 'pinch'; distance: number; midX: number; midY: number; view: DiagramView };

const BUTTON_STEP = 1.2;
const KEY_PAN = 40;

/**
 * Read-only diagram canvas for shared links: fits the diagram when it opens and
 * whenever the space changes (until the visitor moves it), then wheel, pinch,
 * buttons or keys to zoom, drag to pan, double-click to fit. Canvases stay light
 * in dark mode, as in the editor, because diagrams are drawn for a light page.
 */
export function SharedDiagramCanvas({ content, diagramType, title }: SharedDiagramCanvasProps) {
  const { t } = useTranslation();
  const stageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const sizeRef = useRef<Size | null>(null);
  const movedRef = useRef(false);
  const viewRef = useRef<DiagramView>({ scale: 1, x: 0, y: 0 });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<Gesture | null>(null);
  const [view, setView] = useState<DiagramView>(viewRef.current);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorHtml, setErrorHtml] = useState('');
  const [dragging, setDragging] = useState(false);

  const applyView = useCallback((next: DiagramView, moved = true) => {
    viewRef.current = next;
    movedRef.current = moved;
    setView(next);
  }, []);

  const stageSize = (): Size | null => {
    const stage = stageRef.current;
    return stage ? { width: stage.clientWidth, height: stage.clientHeight } : null;
  };

  const fit = useCallback(() => {
    const stage = stageSize();
    if (stage && sizeRef.current) applyView(fitView(stage, sizeRef.current), false);
  }, [applyView]);

  const actualSize = useCallback(() => {
    const stage = stageSize();
    const size = sizeRef.current;
    if (!stage || !size) return;
    applyView({ scale: 1, x: (stage.width - size.width) / 2, y: (stage.height - size.height) / 2 });
  }, [applyView]);

  const zoomAtCenter = useCallback((factor: number) => {
    const stage = stageSize();
    if (stage) applyView(zoomView(viewRef.current, factor, stage.width / 2, stage.height / 2));
  }, [applyView]);

  // Render, then size the SVG at its natural dimensions so the transform does all the scaling.
  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    sizeRef.current = null;
    (async () => {
      let svg: string | null = null;
      let error = '';
      try {
        const result = await renderDiagram(content, diagramType);
        if ('svg' in result) svg = result.svg;
        else error = result.error;
      } catch {
        error = t('diagram.render.error');
      }
      const host = contentRef.current;
      if (cancelled || !host) return;
      if (svg === null) {
        host.innerHTML = '';
        setErrorHtml(renderErrorHtml(error || t('diagram.render.error'), { boxed: true }));
        setStatus('error');
        return;
      }
      host.innerHTML = sanitizeSvg(svg);
      const element = host.querySelector('svg');
      if (!element) {
        setErrorHtml(renderErrorHtml(t('diagram.render.error'), { boxed: true }));
        setStatus('error');
        return;
      }
      const box = element.viewBox?.baseVal;
      const width = box && box.width ? box.width : parseFloat(element.getAttribute('width') || '') || element.getBoundingClientRect().width;
      const height = box && box.height ? box.height : parseFloat(element.getAttribute('height') || '') || element.getBoundingClientRect().height;
      element.removeAttribute('width');
      element.removeAttribute('height');
      element.style.maxWidth = 'none';
      element.style.width = `${width}px`;
      element.style.height = `${height}px`;
      element.style.display = 'block';
      sizeRef.current = { width, height };
      setStatus('ready');
      fit();
    })();
    return () => {
      cancelled = true;
    };
  }, [content, diagramType, fit, t]);

  // Opening the side panel, rotating the phone or entering full screen refits, unless the visitor moved the diagram.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!movedRef.current) fit();
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [fit]);

  // The page is the viewer, so the plain wheel zooms; a trackpad pinch arrives as Ctrl + wheel.
  useNonPassiveWheel(
    stageRef,
    status === 'ready'
      ? (event) => {
          event.preventDefault();
          const rect = stageRef.current!.getBoundingClientRect();
          applyView(zoomView(viewRef.current, wheelZoomFactor(event.deltaY, event.ctrlKey), event.clientX - rect.left, event.clientY - rect.top));
        }
      : null,
    status,
  );

  const localPoint = (clientX: number, clientY: number) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const startGesture = () => {
    const points = [...pointersRef.current.values()];
    if (points.length >= 2) {
      const [a, b] = points;
      const mid = localPoint((a.x + b.x) / 2, (a.y + b.y) / 2);
      gestureRef.current = { kind: 'pinch', distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, midX: mid.x, midY: mid.y, view: viewRef.current };
    } else if (points.length === 1) {
      gestureRef.current = { kind: 'pan', x: points[0].x, y: points[0].y, view: viewRef.current };
    } else {
      gestureRef.current = null;
    }
    setDragging(points.length > 0);
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (status !== 'ready' || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    startGesture();
  };

  const onPointerMove = (event: React.PointerEvent) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const gesture = gestureRef.current;
    if (!gesture) return;
    if (gesture.kind === 'pinch') {
      const [a, b] = [...pointersRef.current.values()];
      if (!b) return;
      const mid = localPoint((a.x + b.x) / 2, (a.y + b.y) / 2);
      const zoomed = zoomView(gesture.view, Math.hypot(a.x - b.x, a.y - b.y) / gesture.distance, gesture.midX, gesture.midY);
      applyView({ ...zoomed, x: zoomed.x + mid.x - gesture.midX, y: zoomed.y + mid.y - gesture.midY });
    } else {
      applyView({ ...gesture.view, x: gesture.view.x + event.clientX - gesture.x, y: gesture.view.y + event.clientY - gesture.y });
    }
  };

  const onPointerEnd = (event: React.PointerEvent) => {
    if (!pointersRef.current.delete(event.pointerId)) return;
    // Lifting one finger of a pinch continues as a pan from where the view is now.
    startGesture();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (status !== 'ready' || event.metaKey || event.ctrlKey || event.altKey) return;
    const pan = (dx: number, dy: number) => applyView({ ...viewRef.current, x: viewRef.current.x + dx, y: viewRef.current.y + dy });
    const actions: Record<string, () => void> = {
      '+': () => zoomAtCenter(BUTTON_STEP),
      '=': () => zoomAtCenter(BUTTON_STEP),
      '-': () => zoomAtCenter(1 / BUTTON_STEP),
      '0': fit,
      '1': actualSize,
      ArrowLeft: () => pan(KEY_PAN, 0),
      ArrowRight: () => pan(-KEY_PAN, 0),
      ArrowUp: () => pan(0, KEY_PAN),
      ArrowDown: () => pan(0, -KEY_PAN),
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };

  return (
    <div className="relative h-full w-full bg-white">
      <div
        ref={stageRef}
        role="img"
        aria-label={t('sharedView.canvasLabel', { title })}
        aria-describedby="shared-canvas-hint"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onDoubleClick={fit}
        className={`absolute inset-0 overflow-hidden touch-none select-none focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-500/50 ${
          status === 'ready' ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
      >
        <div
          ref={contentRef}
          className="absolute left-0 top-0 origin-top-left"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        />
        {status === 'loading' && (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-gray-400">{t('sharedView.loading')}</p>
        )}
        {status === 'error' && (
          <div className="absolute inset-0 flex items-center justify-center p-6 bg-gray-50 dark:bg-gray-950">
            <div className="max-w-lg" dangerouslySetInnerHTML={{ __html: errorHtml }} />
          </div>
        )}
      </div>
      <p id="shared-canvas-hint" className="sr-only">{t('sharedView.canvasHint')}</p>
      <ZoomControls
        className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4"
        percent={Math.round(view.scale * 100)}
        onZoomIn={() => zoomAtCenter(BUTTON_STEP)}
        onZoomOut={() => zoomAtCenter(1 / BUTTON_STEP)}
        onActualSize={actualSize}
        onFit={fit}
        disabled={status !== 'ready'}
      />
    </div>
  );
}
