import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiService from '../services/api';
import type { Diagram, ProjectWithDiagrams } from '../types/project';
import { MarkdownPreview } from '../components/MarkdownPreview';
import {
  buildDeck,
  presentableFolders,
  resolveSlideIndex,
  slideNotes,
  type Slide,
} from '../utils/presentation';
import DeckSelector from '../components/presentation/DeckSelector';
import DiagramSlideView, { type SlideView } from '../components/presentation/DiagramSlideView';
import TitleSlideView from '../components/presentation/TitleSlideView';
import OverviewDialog from '../components/presentation/OverviewDialog';
import ShortcutsDialog from '../components/presentation/ShortcutsDialog';
import PresentationTimer from '../components/presentation/PresentationTimer';
import PresentationIcon from '../components/presentation/PresentationIcon';
import { prefetchSlideRender } from '../components/presentation/slideRenderCache';

const FIT_VIEW: SlideView = { zoom: 1, x: 0, y: 0 };
const ZOOM_STEP = 1.25;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 6;
const IDLE_MS = 2500;
const SWIPE_PX = 50;

/** Keys typed into a field (or with a modifier, e.g. browser shortcuts) are not presentation shortcuts. */
function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && !!target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
}

/** Nearest diagram slide from `index` in direction `step`, skipping title slides. */
function neighbourDiagram(slides: Slide[], index: number, step: 1 | -1): Diagram | undefined {
  for (let i = index + step; i >= 0 && i < slides.length; i += step) {
    const slide = slides[i];
    if (slide.kind === 'diagram') return slide.diagram;
  }
  return undefined;
}

/**
 * Full-screen presentation of the whole project or one folder:
 * /projects/:projectId/present?folder=<id>&slide=<slideKey>
 *
 * The URL holds the deck (`folder`) and the current slide (`slide`, replaced on
 * every move so a refresh or a shared link reopens the same slide); `start=<diagramId>`
 * opens at a diagram when there is no `slide` yet.
 */
export default function FolderPresentationPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const folderId = searchParams.get('folder');
  const slideKey = searchParams.get('slide');
  const startId = searchParams.get('start');

  const [project, setProject] = useState<ProjectWithDiagrams | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [deckMenuOpen, setDeckMenuOpen] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [showTimer, setShowTimer] = useState(false);
  const [timerStart, setTimerStart] = useState(() => Date.now());
  const [idle, setIdle] = useState(false);
  // Zoom belongs to one slide: a view saved for another key reads as "fit".
  const [view, setView] = useState<SlideView & { key: string }>({ key: '', ...FIT_VIEW });
  const rootRef = useRef<HTMLDivElement>(null);
  const touchRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!projectId) return;
    apiService
      .getProject(projectId)
      .then(setProject)
      .catch(() => setLoadError(true));
  }, [projectId]);

  const { slides } = useMemo(
    () => (project ? buildDeck(project, folderId) : { slides: [] as Slide[], title: '' }),
    [project, folderId],
  );
  const folders = useMemo(() => (project ? presentableFolders(project) : []), [project]);
  const projectCount = project ? project.diagrams.length + folders.reduce((sum, f) => sum + f.count, 0) : 0;

  const index = useMemo(() => resolveSlideIndex(slides, slideKey, startId), [slides, slideKey, startId]);
  const current: Slide | undefined = slides[index];
  const currentView = current && view.key === current.key ? view : FIT_VIEW;
  const canZoom = current?.kind === 'diagram' && current.diagram.diagram_type !== 'freehand';
  const notes = current ? slideNotes(current) : '';
  const notesVisible = showNotes && !!notes;

  const titleOf = useCallback(
    (slide: Slide) =>
      slide.kind === 'diagram' ? slide.diagram.title : slide.variant === 'root' ? t('presentation.rootSection') : slide.name,
    [t],
  );

  // Leave to the current diagram (or the first one after a title slide).
  const exitDiagramId = current?.kind === 'diagram' ? current.diagram.id : neighbourDiagram(slides, index, 1)?.id;
  const exitTo = projectId ? `/projects/${projectId}${exitDiagramId ? `/diagrams/${exitDiagramId}` : ''}` : '/';

  const updateParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          mutate(next);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const go = useCallback(
    (next: number) => {
      const target = slides[Math.max(0, Math.min(slides.length - 1, next))];
      if (!target || target.key === slides[index]?.key) return;
      updateParams((params) => {
        params.set('slide', target.key);
        params.delete('start');
      });
    },
    [slides, index, updateParams],
  );

  const selectDeck = useCallback(
    (nextFolderId: string | null) => {
      updateParams((params) => {
        if (nextFolderId) params.set('folder', nextFolderId);
        else params.delete('folder');
        params.delete('slide');
        params.delete('start');
      });
    },
    [updateParams],
  );

  const exit = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    navigate(exitTo);
  }, [navigate, exitTo]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen?.();
  }, []);

  /** Multiply the zoom by `factor`, or back to fit with `null`; the pan scales along to keep the centre. */
  const zoomBy = useCallback(
    (factor: number | null) => {
      if (!current || !canZoom) return;
      const key = current.key;
      setView((prev) => {
        const base = prev.key === key ? prev : { key, ...FIT_VIEW };
        if (factor === null) return { key, ...FIT_VIEW };
        let zoom = Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, base.zoom * factor)) * 100) / 100;
        if (Math.abs(zoom - 1) < 0.05) zoom = 1;
        if (zoom === 1) return { key, ...FIT_VIEW };
        const ratio = zoom / base.zoom;
        return { key, zoom, x: base.x * ratio, y: base.y * ratio };
      });
    },
    [current, canZoom],
  );

  const pan = useCallback(
    (x: number, y: number) => {
      if (!current) return;
      const key = current.key;
      setView((prev) => (prev.key === key ? { ...prev, x, y } : prev));
    },
    [current],
  );

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // In full screen, hide the controls and the cursor after a moment without the mouse.
  const autoHide = isFullscreen && !overviewOpen && !helpOpen && !deckMenuOpen && !blackout;
  useEffect(() => {
    if (!autoHide) {
      setIdle(false);
      return;
    }
    let timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    const events = ['mousemove', 'pointerdown', 'touchstart'] as const;
    events.forEach((name) => window.addEventListener(name, wake, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, wake));
    };
  }, [autoHide]);
  const hideChrome = autoHide && idle;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (blackout) {
        // Any key brings the slide back.
        if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
          e.preventDefault();
          setBlackout(false);
        }
        return;
      }
      // Dialogs and the deck menu handle their own keys.
      if (overviewOpen || helpOpen || deckMenuOpen) return;
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      switch (key) {
        case 'ArrowRight':
        case 'PageDown':
          e.preventDefault();
          go(index + 1);
          break;
        case ' ':
          e.preventDefault();
          go(e.shiftKey ? index - 1 : index + 1);
          break;
        case 'ArrowLeft':
        case 'PageUp':
        case 'Backspace':
          e.preventDefault();
          go(index - 1);
          break;
        case 'Home':
          e.preventDefault();
          go(0);
          break;
        case 'End':
          e.preventDefault();
          go(slides.length - 1);
          break;
        case 'n':
          setShowNotes((v) => !v);
          break;
        case 'f':
          toggleFullscreen();
          break;
        case 'g':
          e.preventDefault();
          setOverviewOpen(true);
          break;
        case 'b':
        case '.':
          setBlackout(true);
          break;
        case 't':
          setShowTimer((v) => !v);
          break;
        case '?':
          e.preventDefault();
          setHelpOpen(true);
          break;
        case '+':
        case '=':
          zoomBy(ZOOM_STEP);
          break;
        case '-':
        case '_':
          zoomBy(1 / ZOOM_STEP);
          break;
        case '0':
          zoomBy(null);
          break;
        case 'Escape':
          // Escape first drops the zoom; in browser full screen it only leaves full screen.
          if (currentView.zoom !== 1) zoomBy(null);
          else if (!document.fullscreenElement) exit();
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [blackout, overviewOpen, helpOpen, deckMenuOpen, go, index, slides.length, toggleFullscreen, zoomBy, currentView.zoom, exit]);

  // Render the neighbouring diagrams ahead, once the current slide had its turn.
  useEffect(() => {
    if (slides.length === 0) return;
    const timer = window.setTimeout(() => {
      for (const step of [1, -1] as const) {
        const diagram = neighbourDiagram(slides, index, step);
        if (diagram) prefetchSlideRender(diagram);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [slides, index]);

  const swipeEnabled = current?.kind === 'title' || (canZoom && currentView.zoom === 1);
  const onTouchStart = (e: React.TouchEvent) => {
    touchRef.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchRef.current;
    touchRef.current = null;
    if (!start || !swipeEnabled) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? index + 1 : index - 1);
  };

  const iconButton = 'btn btn-ghost btn-sm px-2! aria-pressed:bg-gray-800 aria-pressed:text-purple-300';
  const fade = `transition-opacity duration-300 ${hideChrome ? 'opacity-0 disabled:opacity-0 pointer-events-none' : ''}`;

  if (loadError || (project && slides.length === 0)) {
    const canPresentProject = !loadError && !!folderId && projectCount > 0;
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-4 bg-gray-950 text-gray-300 p-4 text-center">
        <p>{loadError ? t('presentation.loadError') : t('presentation.empty')}</p>
        <div className="dark flex flex-wrap justify-center gap-2">
          {canPresentProject && (
            <button type="button" onClick={() => selectDeck(null)} className="btn btn-primary">
              {t('presentation.presentWholeProject')}
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate(projectId ? `/projects/${projectId}` : '/')}
            className="btn btn-secondary"
          >
            {t('presentation.back')}
          </button>
        </div>
      </div>
    );
  }

  if (!project || !current) {
    return (
      <div className="h-screen flex items-center justify-center bg-gray-950 text-gray-400">{t('common.loading')}</div>
    );
  }

  const counter = t('presentation.counter', { current: index + 1, total: slides.length });

  return (
    <div
      ref={rootRef}
      className={`h-screen flex flex-col bg-gray-950 text-gray-100 overflow-hidden ${hideChrome ? 'cursor-none' : ''}`}
    >
      {/* `dark` switches the design-system classes to their dark variant: the stage is always dark. */}
      <header
        className={`dark relative z-20 flex items-center gap-1 sm:gap-1.5 px-3 sm:px-4 py-2 border-b border-white/10 ${fade} ${
          hideChrome ? 'has-focus-visible:opacity-100 has-focus-visible:pointer-events-auto' : ''
        }`}
      >
        <div className="min-w-0 flex-1">
          <DeckSelector
            projectName={project.name}
            projectCount={projectCount}
            folders={folders}
            folderId={folderId}
            open={deckMenuOpen}
            onOpenChange={setDeckMenuOpen}
            onSelect={selectDeck}
          />
          <h1 className="text-sm font-semibold truncate">{titleOf(current)}</h1>
        </div>

        {showTimer && <PresentationTimer startedAt={timerStart} onReset={() => setTimerStart(Date.now())} />}
        <span className="text-xs tabular-nums text-gray-400 px-1" aria-hidden="true">{counter}</span>

        <button
          type="button"
          onClick={() => setOverviewOpen(true)}
          aria-label={t('presentation.overview')}
          title={`${t('presentation.overview')} (G)`}
          className={iconButton}
        >
          <PresentationIcon name="grid" />
        </button>
        <button
          type="button"
          onClick={() => setShowTimer((v) => !v)}
          aria-pressed={showTimer}
          aria-label={t('presentation.timer')}
          title={`${t('presentation.timer')} (T)`}
          className={`${iconButton} hidden sm:inline-flex`}
        >
          <PresentationIcon name="clock" />
        </button>
        <button
          type="button"
          onClick={() => setShowNotes((v) => !v)}
          disabled={!notes}
          aria-pressed={notesVisible}
          aria-label={t('presentation.notes')}
          title={notes ? `${t('presentation.notes')} (N)` : t('presentation.noNotes')}
          className={iconButton}
        >
          <PresentationIcon name="notes" />
        </button>
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          aria-label={t('presentation.shortcuts')}
          title={`${t('presentation.shortcuts')} (?)`}
          className={`${iconButton} hidden sm:inline-flex`}
        >
          <PresentationIcon name="help" />
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? t('presentation.exitFullscreen') : t('presentation.fullscreen')}
          title={`${isFullscreen ? t('presentation.exitFullscreen') : t('presentation.fullscreen')} (F)`}
          className={iconButton}
        >
          <PresentationIcon name="fullscreen" />
        </button>
        <button
          type="button"
          onClick={exit}
          aria-label={t('presentation.exit')}
          title={`${t('presentation.exit')} (Esc)`}
          className={iconButton}
        >
          <PresentationIcon name="close" />
        </button>
      </header>

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {t('presentation.slideAnnouncement', { current: index + 1, total: slides.length, title: titleOf(current) })}
      </p>

      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        <main
          className="flex-1 min-w-0 min-h-0 relative flex items-center justify-center p-3 sm:p-6"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {current.kind === 'title' ? (
            <TitleSlideView slide={current} title={titleOf(current)} projectName={project.name} />
          ) : (
            <DiagramSlideView diagram={current.diagram} view={currentView} onPan={pan} />
          )}

          <button
            type="button"
            onClick={() => go(index - 1)}
            disabled={index === 0}
            aria-label={t('presentation.previous')}
            className={`dark absolute left-1 sm:left-2 top-1/2 -translate-y-1/2 btn btn-ghost h-12 px-1! sm:px-2! ${fade}`}
          >
            <PresentationIcon name="previous" className="w-8 h-8" />
          </button>
          <button
            type="button"
            onClick={() => go(index + 1)}
            disabled={index === slides.length - 1}
            aria-label={t('presentation.next')}
            className={`dark absolute right-1 sm:right-2 top-1/2 -translate-y-1/2 btn btn-ghost h-12 px-1! sm:px-2! ${fade}`}
          >
            <PresentationIcon name="next" className="w-8 h-8" />
          </button>

          {canZoom && (
            <div
              role="group"
              aria-label={t('presentation.zoom')}
              className={`dark absolute bottom-5 right-5 sm:bottom-8 sm:right-8 flex items-center gap-0.5 p-1 rounded-lg border border-gray-800 bg-gray-900/90 shadow-lg ${fade}`}
            >
              <button
                type="button"
                onClick={() => zoomBy(1 / ZOOM_STEP)}
                disabled={currentView.zoom <= MIN_ZOOM}
                aria-label={t('presentation.zoomOut')}
                title={`${t('presentation.zoomOut')} (−)`}
                className="btn btn-ghost btn-sm px-2!"
              >
                <PresentationIcon name="zoomOut" className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => zoomBy(null)}
                disabled={currentView.zoom === 1}
                aria-label={t('presentation.zoomReset')}
                title={`${t('presentation.zoomReset')} (0)`}
                className="btn btn-ghost btn-sm px-2! min-w-14 font-mono tabular-nums text-xs disabled:opacity-100"
              >
                {Math.round(currentView.zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => zoomBy(ZOOM_STEP)}
                disabled={currentView.zoom >= MAX_ZOOM}
                aria-label={t('presentation.zoomIn')}
                title={`${t('presentation.zoomIn')} (+)`}
                className="btn btn-ghost btn-sm px-2!"
              >
                <PresentationIcon name="zoomIn" className="w-4 h-4" />
              </button>
            </div>
          )}
        </main>

        {notesVisible && (
          <aside
            aria-label={t('presentation.notes')}
            className="dark shrink-0 flex flex-col max-h-[40vh] md:max-h-none md:w-80 border-t md:border-t-0 md:border-l border-white/10"
          >
            <div className="flex items-center justify-between px-4 pt-3">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-400">{t('presentation.notes')}</h2>
              <button
                type="button"
                onClick={() => setShowNotes(false)}
                aria-label={t('presentation.hideNotes')}
                className="btn btn-ghost btn-sm px-2!"
              >
                <PresentationIcon name="close" className="w-4 h-4" />
              </button>
            </div>
            <div className="min-h-0 overflow-y-auto px-4 pb-4 pt-2">
              <MarkdownPreview tone="invert">{notes}</MarkdownPreview>
            </div>
          </aside>
        )}
      </div>

      <footer className="h-1 bg-white/10" aria-hidden="true">
        <div className="h-full bg-purple-500 transition-all" style={{ width: `${((index + 1) / slides.length) * 100}%` }} />
      </footer>

      {overviewOpen && (
        <OverviewDialog
          slides={slides}
          currentIndex={index}
          titleOf={titleOf}
          onJump={(i) => {
            setOverviewOpen(false);
            go(i);
          }}
          onClose={() => setOverviewOpen(false)}
        />
      )}
      {helpOpen && <ShortcutsDialog onClose={() => setHelpOpen(false)} />}
      {blackout && (
        <button
          type="button"
          onClick={() => setBlackout(false)}
          aria-label={t('presentation.blackoutExit')}
          className="fixed inset-0 z-50 bg-black cursor-none focus:outline-hidden"
        />
      )}
    </div>
  );
}
