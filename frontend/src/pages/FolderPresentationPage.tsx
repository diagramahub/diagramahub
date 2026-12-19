import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiService from '../services/api';
import type { Diagram, ProjectWithDiagrams } from '../types/project';
import {
  buildDeck,
  presentableFolders,
  resolveSlideIndex,
  slideNotes,
  type Slide,
} from '../utils/presentation';
import DeckSelector from '../components/presentation/DeckSelector';
import DiagramSlideView, { type SlideOverlayContext, type SlideView } from '../components/presentation/DiagramSlideView';
import TitleSlideView from '../components/presentation/TitleSlideView';
import OverviewDialog from '../components/presentation/OverviewDialog';
import ShortcutsDialog from '../components/presentation/ShortcutsDialog';
import PresentationTimer from '../components/presentation/PresentationTimer';
import PresentationIcon from '../components/presentation/PresentationIcon';
import { prefetchSlideRender } from '../components/presentation/slideRenderCache';
import InkLayer from '../components/presentation/InkLayer';
import PresenterToolbar from '../components/presentation/PresenterToolbar';
import DescriptionPanel from '../components/presentation/DescriptionPanel';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  PEN_SIZES,
  commitInk,
  parseInk,
  serializeInk,
  undoInk,
  type InkSlide,
  type InkStroke,
  type InkTool,
} from '../utils/presentationInk';
import {
  DESCRIPTION_FONT_SIZES,
  loadPresentationPrefs,
  savePresentationPrefs,
  type PresentationPrefs,
} from '../utils/presentationPrefs';

const FIT_VIEW: SlideView = { zoom: 1, x: 0, y: 0 };
const ZOOM_STEP = 1.25;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 6;
const IDLE_MS = 2500;
const SWIPE_PX = 50;
const HINT_MS = 9000;
const NO_ANCHOR = () => null;
// Touch screens get a hint about swiping and the toolbar instead of keys.
const coarsePointer = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const TITLE_OVERLAY: SlideOverlayContext = { anchor: NO_ANCHOR, layoutKey: 0, zoom: 1 };

const inkStorageKey = (projectId: string | undefined) => `presentation.ink.${projectId ?? ''}`;

function loadInk(projectId: string | undefined): Record<string, InkSlide> {
  try {
    return parseInk(sessionStorage.getItem(inkStorageKey(projectId)));
  } catch {
    return {};
  }
}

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
  useDocumentTitle(project?.name, '▶ ');
  const [loadError, setLoadError] = useState(false);
  const [prefs, setPrefs] = useState<PresentationPrefs>(loadPresentationPrefs);
  const [tool, setTool] = useState<InkTool>('cursor');
  // Drawings last for the browser tab (sessionStorage), per slide; undo history only in memory.
  const [ink, setInk] = useState<Record<string, InkSlide>>(() => loadInk(projectId));
  const [hintVisible, setHintVisible] = useState(() => !loadPresentationPrefs().hintSeen);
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
  const notesVisible = prefs.showDescription && !!notes;
  const slideInk = current ? ink[current.key] : undefined;

  const updatePrefs = useCallback((patch: Partial<PresentationPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePresentationPrefs(next);
      return next;
    });
  }, []);
  const toggleDescription = useCallback(
    () => updatePrefs({ showDescription: !prefs.showDescription }),
    [updatePrefs, prefs.showDescription],
  );
  const dismissHint = useCallback(() => {
    setHintVisible(false);
    updatePrefs({ hintSeen: true });
  }, [updatePrefs]);

  const setSlideStrokes = useCallback((key: string, strokes: InkStroke[]) => {
    setInk((prev) => ({ ...prev, [key]: commitInk(prev[key], strokes) }));
  }, []);
  const undoSlideInk = useCallback(() => {
    if (!current) return;
    const key = current.key;
    setInk((prev) => (prev[key]?.past.length ? { ...prev, [key]: undoInk(prev[key]) } : prev));
  }, [current]);
  const clearSlideInk = useCallback(() => {
    if (current && slideInk?.strokes.length) setSlideStrokes(current.key, []);
  }, [current, slideInk, setSlideStrokes]);
  // Same key again puts the tool down.
  const pickTool = useCallback((next: InkTool) => setTool((prev) => (prev === next ? 'cursor' : next)), []);

  useEffect(() => {
    try {
      sessionStorage.setItem(inkStorageKey(projectId), serializeInk(ink));
    } catch {
      // Full or unavailable storage: the drawings stay until the page closes.
    }
  }, [ink, projectId]);

  useEffect(() => {
    if (!hintVisible) return;
    const timer = window.setTimeout(dismissHint, HINT_MS);
    return () => window.clearTimeout(timer);
  }, [hintVisible, dismissHint]);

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
      if (isTypingTarget(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoSlideInk();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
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
        case 'd':
        case 'n':
          toggleDescription();
          break;
        case 'p':
          pickTool('pen');
          break;
        case 'h':
          pickTool('highlighter');
          break;
        case 'l':
          pickTool('laser');
          break;
        case 'e':
          pickTool('eraser');
          break;
        case 'c':
          clearSlideInk();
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
          // Escape first puts the drawing tool down, then drops the zoom;
          // in browser full screen it only leaves full screen.
          if (tool !== 'cursor') setTool('cursor');
          else if (currentView.zoom !== 1) zoomBy(null);
          else if (!document.fullscreenElement) exit();
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    blackout,
    overviewOpen,
    helpOpen,
    deckMenuOpen,
    go,
    index,
    slides.length,
    toggleFullscreen,
    zoomBy,
    currentView.zoom,
    exit,
    tool,
    pickTool,
    toggleDescription,
    clearSlideInk,
    undoSlideInk,
  ]);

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

  // A drawing tool takes the touch: dragging draws instead of changing slides.
  const swipeEnabled = tool === 'cursor' && (current?.kind === 'title' || (canZoom && currentView.zoom === 1));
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

  const penPx = PEN_SIZES.find((size) => size.id === prefs.penSize)?.px ?? 4;
  const inkColor = tool === 'highlighter' ? prefs.highlighterColor : prefs.penColor;
  const renderInk = (context: SlideOverlayContext) => (
    <InkLayer
      key={current.key}
      strokes={slideInk?.strokes ?? []}
      tool={tool}
      color={inkColor}
      penWidth={penPx}
      zoom={context.zoom}
      anchor={context.anchor}
      layoutKey={context.layoutKey}
      onChange={(strokes) => setSlideStrokes(current.key, strokes)}
      label={t('presentation.ink.layer')}
    />
  );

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

      <div className={`flex-1 min-h-0 flex flex-col ${prefs.descriptionPosition === 'side' ? 'md:flex-row' : ''}`}>
        <main
          className="flex-1 min-w-0 min-h-0 relative flex items-center justify-center px-3 pt-3 pb-16 sm:px-6 sm:pt-6 sm:pb-20"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {current.kind === 'title' ? (
            <div className="relative w-full h-full flex items-center justify-center">
              <TitleSlideView slide={current} title={titleOf(current)} projectName={project.name} />
              {renderInk(TITLE_OVERLAY)}
            </div>
          ) : (
            <DiagramSlideView diagram={current.diagram} view={currentView} onPan={pan} renderOverlay={renderInk} />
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

          {hintVisible && !hideChrome && (
            <div
              role="status"
              className="dark absolute bottom-16 sm:bottom-20 left-1/2 -translate-x-1/2 z-10 flex items-center gap-3 w-max max-w-[calc(100%-2rem)] px-4 py-2.5 rounded-xl border border-purple-500/30 bg-gray-900/95 shadow-lg text-sm text-gray-200"
            >
              <span>{t(coarsePointer ? 'presentation.hintTouch' : 'presentation.hint')}</span>
              <button type="button" onClick={dismissHint} className="btn btn-secondary btn-sm shrink-0">
                {t('presentation.hintDismiss')}
              </button>
            </div>
          )}

          <PresenterToolbar
            index={index}
            total={slides.length}
            onPrevious={() => go(index - 1)}
            onNext={() => go(index + 1)}
            onOverview={() => setOverviewOpen(true)}
            tool={tool}
            onTool={setTool}
            color={inkColor}
            onColor={(color) => updatePrefs(tool === 'highlighter' ? { highlighterColor: color } : { penColor: color })}
            penSize={prefs.penSize}
            onPenSize={(penSize) => updatePrefs({ penSize })}
            canUndo={!!slideInk?.past.length}
            onUndo={undoSlideInk}
            hasInk={!!slideInk?.strokes.length}
            onClear={clearSlideInk}
            hasDescription={!!notes}
            descriptionShown={notesVisible}
            onToggleDescription={toggleDescription}
            zoom={{
              enabled: canZoom,
              value: currentView.zoom,
              min: MIN_ZOOM,
              max: MAX_ZOOM,
              onIn: () => zoomBy(ZOOM_STEP),
              onOut: () => zoomBy(1 / ZOOM_STEP),
              onReset: () => zoomBy(null),
            }}
            className={fade}
          />
        </main>

        {notesVisible && (
          <DescriptionPanel
            text={notes}
            position={prefs.descriptionPosition}
            onPosition={(descriptionPosition) => updatePrefs({ descriptionPosition })}
            size={prefs.descriptionSize}
            onSize={(size) =>
              updatePrefs({ descriptionSize: Math.max(0, Math.min(DESCRIPTION_FONT_SIZES.length - 1, size)) })
            }
            onClose={() => updatePrefs({ showDescription: false })}
          />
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
