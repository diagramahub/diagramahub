import { useEffect, useState, useRef, useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../services/api";
import { SharedLinkInfo, SharedDiagram } from "../types/sharing";
import AccessCodeForm from "../components/AccessCodeForm";
import FreehandCanvas from "../components/FreehandCanvas";
import BottomSheet from "../components/BottomSheet";
import { apiErrorMessage, apiErrorStatus } from "../utils/apiError";
import { BrandLogo } from '../components/BrandLogo';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useIsMobile } from '../hooks/useIsMobile';
import { diagramTypeBadge } from '../utils/diagramTypes';
import { PANEL_DEFAULT_WIDTH, clampPanelWidth } from '../utils/sharedView';
import { SharedDiagramCanvas } from '../components/shared/SharedDiagramCanvas';
import { SharedCodeViewer } from '../components/shared/SharedCodeViewer';
import { SharedDescription } from '../components/shared/SharedDescription';
import { ZoomControls } from '../components/shared/ZoomControls';

// Sketch zoom (FreehandCanvas keeps its own pan)
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 10;
const ZOOM_STEP = 1.2;

type PanelTab = 'description' | 'code';

const PANEL_WIDTH_KEY = 'dh.sharedView.panelWidth';
/** The description opens beside the diagram from this window width on. */
const OPEN_DESCRIPTION_MIN_WIDTH = 1024;

function savedPanelWidth(): number {
  const saved = Number(typeof localStorage !== 'undefined' ? localStorage.getItem(PANEL_WIDTH_KEY) : NaN);
  return clampPanelWidth(Number.isFinite(saved) && saved > 0 ? saved : PANEL_DEFAULT_WIDTH, window.innerWidth);
}

export default function SharedDiagramPage() {
  const { t } = useTranslation();
  const { token } = useParams<{ token: string }>();
  const isMobile = useIsMobile();

  // State
  const [linkInfo, setLinkInfo] = useState<SharedLinkInfo | null>(null);
  const [diagram, setDiagram] = useState<SharedDiagram | null>(null);
  useDocumentTitle(diagram?.title || linkInfo?.diagram_title);
  const [pageState, setPageState] = useState<
    'loading' | 'not_found' | 'expired' | 'gone' | 'access_code' | 'diagram' | 'error'
  >('loading');
  const [accessError, setAccessError] = useState<string | null>(null);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [panel, setPanel] = useState<PanelTab | null>(null);
  const [panelWidth, setPanelWidth] = useState(savedPanelWidth);
  const [linkCopied, setLinkCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [sketchZoom, setSketchZoom] = useState(1);
  const rootRef = useRef<HTMLDivElement>(null);
  const resizeRef = useRef<{ x: number; width: number } | null>(null);

  const openDiagram = useCallback((data: SharedDiagram) => {
    setDiagram(data);
    setPageState('diagram');
    // A description is meant to be read: on wide screens it opens beside the diagram.
    if (data.description && window.innerWidth >= OPEN_DESCRIPTION_MIN_WIDTH) setPanel('description');
  }, []);

  const fetchDiagram = useCallback(async () => {
    if (!token) return;
    try {
      openDiagram(await api.getSharedDiagram(token));
    } catch (err: unknown) {
      const status = apiErrorStatus(err);
      if (status === 410) {
        setPageState('gone');
      } else if (status === 404) {
        setPageState('not_found');
      } else {
        setPageState('error');
      }
    }
  }, [token, openDiagram]);

  // Fetch link info on mount
  useEffect(() => {
    if (!token) {
      setPageState('not_found');
      return;
    }

    const fetchLinkInfo = async () => {
      try {
        const info = await api.getSharedLinkInfo(token);
        setLinkInfo(info);

        if (info.is_expired) {
          setPageState('expired');
          return;
        }

        if (info.requires_code) {
          setPageState('access_code');
        } else {
          // Public link — fetch diagram directly
          await fetchDiagram();
        }
      } catch (err: unknown) {
        const status = apiErrorStatus(err);
        if (status === 404) {
          setPageState('not_found');
        } else if (status === 410) {
          setPageState('gone');
        } else {
          setPageState('error');
        }
      }
    };

    fetchLinkInfo();
  }, [token, fetchDiagram]);

  const handleVerifyCode = async (code: string) => {
    if (!token) return;
    setVerifying(true);
    setAccessError(null);

    try {
      openDiagram(await api.verifyAccessCode(token, { access_code: code }));
    } catch (err: unknown) {
      const status = apiErrorStatus(err);
      const detail = apiErrorMessage(err) || '';

      if (status === 403) {
        setAccessError(t('sharedView.wrongCode'));
        // Parse attempts remaining from detail
        const match = detail.match(/Intentos restantes: (\d+)/);
        if (match) {
          setAttemptsRemaining(parseInt(match[1], 10));
        }
      } else if (status === 429) {
        setAttemptsRemaining(0);
        setAccessError(t('sharedView.tooManyAttempts'));
      } else if (status === 410) {
        setPageState('expired');
      } else if (status === 404) {
        setPageState('not_found');
      } else {
        setAccessError(t('sharedView.verifyError'));
      }
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!linkCopied) return;
    const timer = window.setTimeout(() => setLinkCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [linkCopied]);

  // iPhone Safari has no element full screen: the button only shows where it works.
  const canFullscreen = typeof document !== 'undefined' && !!document.fullscreenEnabled;

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await rootRef.current?.requestFullscreen();
    } catch { /* full screen not allowed (iframe, browser setting) */ }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkCopied(true);
    } catch { /* clipboard blocked */ }
  };

  const togglePanel = (tab: PanelTab) => setPanel((current) => (current === tab ? null : tab));

  const savePanelWidth = (width: number) => {
    const next = clampPanelWidth(width, window.innerWidth);
    setPanelWidth(next);
    try { localStorage.setItem(PANEL_WIDTH_KEY, String(next)); } catch { /* private mode */ }
  };

  const onResizeStart = (event: React.PointerEvent) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = { x: event.clientX, width: panelWidth };
  };
  const onResizeMove = (event: React.PointerEvent) => {
    const start = resizeRef.current;
    if (start) setPanelWidth(clampPanelWidth(start.width + start.x - event.clientX, window.innerWidth));
  };
  const onResizeEnd = () => {
    if (!resizeRef.current) return;
    resizeRef.current = null;
    savePanelWidth(panelWidth);
  };
  const onResizeKey = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 64 : 24;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      savePanelWidth(panelWidth + step);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      savePanelWidth(panelWidth - step);
    }
  };

  // Loading state
  if (pageState === 'loading') {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-purple-600 rounded-xl mb-4">
            <svg className="animate-spin h-8 w-8 text-white" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
          </div>
          <p className="text-gray-600 dark:text-gray-400">{t('sharedView.loading')}</p>
        </div>
      </div>
    );
  }

  // 404 - Not found
  if (pageState === 'not_found') {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex items-center justify-center p-4">
        <div className="text-center max-w-md">
          <div className="w-20 h-20 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-gray-100 mb-2">{t('sharedView.notFoundTitle')}</h1>
          <p className="text-gray-500 dark:text-gray-400">
            {t('sharedView.notFoundMessage')}
          </p>
        </div>
      </div>
    );
  }

  // Expired
  if (pageState === 'expired') {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex items-center justify-center p-4">
        <div className="text-center max-w-md">
          <div className="w-20 h-20 bg-amber-100 dark:bg-amber-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10 text-amber-500 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-gray-100 mb-2">{t('sharedView.expiredTitle')}</h1>
          <p className="text-gray-500 dark:text-gray-400">
            {t('sharedView.expiredMessage')}
          </p>
        </div>
      </div>
    );
  }

  // Gone (diagram deleted or link revoked)
  if (pageState === 'gone') {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex items-center justify-center p-4">
        <div className="text-center max-w-md">
          <div className="w-20 h-20 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-gray-100 mb-2">{t('sharedView.unavailableTitle')}</h1>
          <p className="text-gray-500 dark:text-gray-400">
            {t('sharedView.unavailableMessage')}
          </p>
        </div>
      </div>
    );
  }

  // Generic error
  if (pageState === 'error') {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex items-center justify-center p-4">
        <div className="text-center max-w-md">
          <div className="w-20 h-20 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-gray-100 mb-2">{t('sharedView.errorTitle')}</h1>
          <p className="text-gray-500 dark:text-gray-400">
            {t('sharedView.errorMessage')}
          </p>
        </div>
      </div>
    );
  }

  // Access code form
  if (pageState === 'access_code') {
    return (
      <AccessCodeForm
        onSubmit={handleVerifyCode}
        error={accessError}
        attemptsRemaining={attemptsRemaining}
        loading={verifying}
      />
    );
  }

  // Diagram view
  const title = diagram?.title || linkInfo?.diagram_title || t('sharedView.defaultTitle');
  const type = diagram?.diagram_type || 'mermaid';
  const badge = diagramTypeBadge(type);
  const typeName = type === 'freehand' ? t('diagram.type.freehand') : badge.name;
  const tabs: PanelTab[] = [
    ...(diagram?.description ? (['description'] as const) : []),
    // The code shows only when the owner allowed copying it.
    ...(diagram?.allow_copy_code && diagram?.content ? (['code'] as const) : []),
  ];
  const activePanel = panel && tabs.includes(panel) ? panel : null;
  const lineCount = diagram?.content ? diagram.content.split('\n').length : 0;
  const tabLabel = (tab: PanelTab) => (tab === 'description' ? t('sharedView.description') : t('sharedView.code'));

  const tabIcon = (tab: PanelTab) =>
    tab === 'description' ? (
      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ) : (
      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
      </svg>
    );

  const headerButton =
    'inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100';

  const tabClass = (on: boolean) =>
    `h-11 px-3 text-sm whitespace-nowrap transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-500/50 ${
      on
        ? 'text-gray-900 dark:text-white font-medium shadow-[inset_0_-2px_0_var(--color-purple-600)] dark:shadow-[inset_0_-2px_0_var(--color-purple-400)]'
        : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100'
    }`;

  const panelContent = activePanel && diagram && (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-gray-200 px-2 dark:border-gray-800">
        <div role="tablist" aria-label={t('sharedView.panels')} className="flex gap-1">
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`shared-tab-${tab}`}
              aria-controls="shared-panel"
              aria-selected={activePanel === tab}
              onClick={() => setPanel(tab)}
              className={tabClass(activePanel === tab)}
            >
              {tabLabel(tab)}
              {tab === 'code' && <span className="ml-1.5 text-xs tabular-nums text-gray-400 dark:text-gray-500">{lineCount}</span>}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPanel(null)}
          className="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
          aria-label={t('sharedView.closePanel')}
          title={t('sharedView.closePanel')}
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div id="shared-panel" role="tabpanel" aria-labelledby={`shared-tab-${activePanel}`} className="min-h-0 flex-1">
        {activePanel === 'description' ? (
          <SharedDescription markdown={diagram.description || ''} />
        ) : (
          <SharedCodeViewer code={diagram.content || ''} diagramType={type} title={title} />
        )}
      </div>
    </div>
  );

  return (
    <div ref={rootRef} className="h-dvh bg-gray-50 dark:bg-gray-950 flex flex-col overflow-hidden">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-3 sm:px-4 dark:border-gray-800 dark:bg-gray-900">
        <Link to="/" className="shrink-0 rounded-md focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50" aria-label="DiagramaHub">
          <BrandLogo size="sm" markOnly={isMobile} />
        </Link>
        <span className="h-6 w-px shrink-0 bg-gray-200 dark:bg-gray-700" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{title}</h1>
            <span className={`shrink-0 rounded-sm px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${badge.className}`} title={typeName}>
              {badge.label}
              <span className="sr-only"> ({typeName})</span>
            </span>
          </div>
          {diagram?.owner_name && (
            <p className="truncate text-xs text-gray-500 dark:text-gray-400">{t('sharedView.byOwner', { name: diagram.owner_name })}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {tabs.length > 0 && (
            <div className="flex items-center gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
              {tabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => togglePanel(tab)}
                  aria-pressed={activePanel === tab}
                  aria-label={tabLabel(tab)}
                  title={tabLabel(tab)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2 sm:px-2.5 text-xs font-medium transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50 ${
                    activePanel === tab
                      ? 'bg-white text-purple-700 shadow-xs dark:bg-gray-900 dark:text-purple-300'
                      : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100'
                  }`}
                >
                  {tabIcon(tab)}
                  <span className="hidden sm:inline">{tabLabel(tab)}</span>
                </button>
              ))}
            </div>
          )}
          <span className="mx-1 hidden h-6 w-px bg-gray-200 sm:block dark:bg-gray-700" aria-hidden="true" />
          <button
            type="button"
            onClick={copyLink}
            className={`${headerButton} ${linkCopied ? 'text-green-600 dark:text-green-400' : ''}`}
            aria-label={linkCopied ? t('sharedView.linkCopied') : t('sharedView.copyLink')}
            title={linkCopied ? t('sharedView.linkCopied') : t('sharedView.copyLink')}
          >
            {linkCopied ? (
              <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
            ) : (
              <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg>
            )}
          </button>
          <span className="sr-only" aria-live="polite">{linkCopied ? t('sharedView.linkCopied') : ''}</span>
          {canFullscreen && (
            <button
              type="button"
              onClick={toggleFullscreen}
              className={headerButton}
              aria-label={fullscreen ? t('sharedView.exitFullscreen') : t('sharedView.fullscreen')}
              title={fullscreen ? t('sharedView.exitFullscreen') : t('sharedView.fullscreen')}
            >
              {fullscreen ? (
                <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 9V4.5M9 9H4.5M9 9 3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5 5.25 5.25" /></svg>
              ) : (
                <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" /></svg>
              )}
            </button>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1">
          {type === 'freehand' && diagram ? (
            <div className="relative h-full w-full">
              <FreehandCanvas
                initialState={diagram.rendered_content || diagram.content || ""}
                readOnly
                // Protected links pass the token /verify returned
                imageStore={token ? { load: (fileId) => api.getSharedDiagramFile(token, fileId, diagram.file_token) } : undefined}
                zoom={sketchZoom}
                onZoomChange={setSketchZoom}
              />
              <ZoomControls
                className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4"
                percent={Math.round(sketchZoom * 100)}
                onZoomIn={() => setSketchZoom((z) => Math.min(MAX_ZOOM, z * ZOOM_STEP))}
                onZoomOut={() => setSketchZoom((z) => Math.max(MIN_ZOOM, z / ZOOM_STEP))}
                onActualSize={() => setSketchZoom(1)}
              />
            </div>
          ) : (
            <SharedDiagramCanvas content={diagram?.rendered_content || ''} diagramType={type} title={title} />
          )}
        </main>

        {!isMobile && panelContent && (
          <aside
            className="relative flex max-w-[60vw] shrink-0 flex-col border-l border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
            style={{ width: panelWidth }}
            aria-label={tabLabel(activePanel!)}
            onKeyDown={(event) => { if (event.key === 'Escape') setPanel(null); }}
          >
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={t('sharedView.resizePanel')}
              aria-valuenow={panelWidth}
              tabIndex={0}
              onPointerDown={onResizeStart}
              onPointerMove={onResizeMove}
              onPointerUp={onResizeEnd}
              onPointerCancel={onResizeEnd}
              onKeyDown={onResizeKey}
              className="group absolute inset-y-0 -left-1.5 z-10 w-3 cursor-col-resize touch-none focus:outline-hidden"
            >
              <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-transparent transition-colors group-hover:bg-purple-400 group-focus-visible:bg-purple-500 group-active:bg-purple-500" />
            </div>
            {panelContent}
          </aside>
        )}
      </div>

      <BottomSheet isOpen={isMobile && !!panelContent} onClose={() => setPanel(null)} height="h-[75dvh]">
        {panelContent}
      </BottomSheet>
    </div>
  );
}
