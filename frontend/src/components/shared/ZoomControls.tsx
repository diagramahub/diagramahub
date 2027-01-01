import { useTranslation } from 'react-i18next';

interface ZoomControlsProps {
  percent: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** The percentage button: back to 100 %. */
  onActualSize: () => void;
  /** Fit button; hidden when the canvas cannot fit itself (sketches). */
  onFit?: () => void;
  disabled?: boolean;
  className?: string;
}

const iconButton =
  'inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 hover:text-gray-900 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50 disabled:opacity-40 disabled:pointer-events-none dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white';

/** Floating zoom bar for read-only canvases: zoom out, percentage (100 %), zoom in and fit. */
export function ZoomControls({ percent, onZoomIn, onZoomOut, onActualSize, onFit, disabled = false, className = '' }: ZoomControlsProps) {
  const { t } = useTranslation();
  return (
    <div
      role="toolbar"
      aria-label={t('sharedView.zoomControls')}
      className={`flex items-center gap-0.5 rounded-lg bg-white/95 p-1 shadow-lg ring-1 ring-black/5 backdrop-blur-sm dark:bg-gray-900/95 dark:ring-white/10 ${className}`}
    >
      <button type="button" onClick={onZoomOut} disabled={disabled} className={iconButton} aria-label={t('editor.zoomOut')} title={t('editor.zoomOut')}>
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth={2} d="M5 12h14" /></svg>
      </button>
      <button
        type="button"
        onClick={onActualSize}
        disabled={disabled}
        className="h-8 min-w-14 rounded-md px-1.5 text-xs font-medium tabular-nums text-gray-700 hover:bg-gray-100 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50 disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
        title={t('sharedView.actualSize')}
        aria-label={`${t('sharedView.actualSize')} (${percent}%)`}
      >
        {percent}%
      </button>
      <button type="button" onClick={onZoomIn} disabled={disabled} className={iconButton} aria-label={t('editor.zoomIn')} title={t('editor.zoomIn')}>
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth={2} d="M12 5v14M5 12h14" /></svg>
      </button>
      {onFit && (
        <>
          <span className="mx-0.5 h-5 w-px bg-gray-200 dark:bg-gray-700" aria-hidden="true" />
          <button type="button" onClick={onFit} disabled={disabled} className={iconButton} aria-label={t('editor.fitToScreen')} title={t('editor.fitToScreen')}>
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4" /></svg>
          </button>
        </>
      )}
    </div>
  );
}
