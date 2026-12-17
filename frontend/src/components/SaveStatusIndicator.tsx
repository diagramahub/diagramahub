import { useTranslation } from "react-i18next";

export type SaveStatus = "idle" | "pending" | "saving" | "saved" | "error";

export interface SaveStatusIndicatorProps {
  status: SaveStatus;
  lastSavedTime: Date | null;
  /** Formats how long ago the last save happened ("hace 2 min"). */
  timeAgo: (date: Date) => string;
  /** Retries the failed save; shown only in the error state. */
  onRetry?: () => void;
  /** Saves now (Ctrl/⌘+S); makes the pending state clickable. */
  onSaveNow?: () => void;
  /** Hide the label and keep only the icon (tight headers). */
  compact?: boolean;
  className?: string;
}

const shortcut =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)
    ? "⌘S"
    : "Ctrl+S";

/**
 * Autosave state, the same everywhere it is shown (status bar, description panel,
 * full screen). "No changes" used to cover both an unsaved edit waiting for the
 * debounce and a failed save; each now has its own state.
 */
export function SaveStatusIndicator({
  status,
  lastSavedTime,
  timeAgo,
  onRetry,
  onSaveNow,
  compact = false,
  className = "",
}: SaveStatusIndicatorProps) {
  const { t } = useTranslation();
  const label = (text: string) => (compact ? <span className="sr-only">{text}</span> : <span>{text}</span>);

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-1.5 text-xs whitespace-nowrap ${className}`}
    >
      {status === "saving" && (
        <>
          <svg className="w-3.5 h-3.5 animate-spin text-purple-600 dark:text-purple-400" fill="none" viewBox="0 0 24 24" aria-hidden="true">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-gray-600 dark:text-gray-300">{label(t("editor.saving"))}</span>
        </>
      )}

      {status === "pending" && (
        <button
          type="button"
          onClick={onSaveNow}
          disabled={!onSaveNow}
          title={t("editor.saveStatus.saveNow", { shortcut })}
          className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50 disabled:cursor-default"
        >
          <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
          {label(t("editor.saveStatus.unsaved"))}
        </button>
      )}

      {status === "saved" && (
        <>
          <svg className="w-3.5 h-3.5 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <span className="text-green-600 dark:text-green-400">{label(t("editor.saveStatus.saved"))}</span>
        </>
      )}

      {status === "error" && (
        <>
          <svg className="w-3.5 h-3.5 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          </svg>
          <span className="text-red-600 dark:text-red-400">{label(t("editor.saveStatus.error"))}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="font-medium text-purple-600 dark:text-purple-400 hover:underline rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50"
            >
              {t("editor.saveStatus.retry")}
            </button>
          )}
        </>
      )}

      {status === "idle" &&
        (lastSavedTime ? (
          <span className="text-gray-500 dark:text-gray-400" title={lastSavedTime.toLocaleString()}>
            {compact ? (
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            ) : null}
            {label(t("editor.savedAgo", { time: timeAgo(lastSavedTime) }))}
          </span>
        ) : (
          <span className="text-gray-400 dark:text-gray-500">{label(t("editor.noChanges"))}</span>
        ))}
    </span>
  );
}
