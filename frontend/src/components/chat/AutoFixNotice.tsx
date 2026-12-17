import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { parseAutoFixRequest } from '../../utils/mermaidCheck';
import { ChevronDownIcon, WrenchIcon } from './ChatIcons';

export interface AutoFixNoticeProps {
  /** The persisted automatic-fix request (see utils/mermaidCheck `autoFixRequest`). */
  content: string;
}

/** System event shown instead of the automatic-fix request the chat sent for the user. */
export function AutoFixNotice({ content }: AutoFixNoticeProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const details = parseAutoFixRequest(content);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
        <WrenchIcon className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">{t('chat.autoFix.title')}</span>
        {details && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={detailsId}
            className="inline-flex shrink-0 items-center gap-0.5 rounded-sm font-medium underline-offset-2 hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-500/50"
          >
            {open ? t('chat.autoFix.hideDetails') : t('chat.autoFix.showDetails')}
            <ChevronDownIcon className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
      {details && open && (
        <div
          id={detailsId}
          className="w-full rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 p-2 text-[11px] space-y-1.5"
        >
          {details.error && (
            <p className="text-gray-700 dark:text-gray-300 break-words">
              <span className="font-medium">{t('chat.autoFix.errorLabel')}:</span> {details.error}
            </p>
          )}
          {details.code && (
            <pre className="max-h-40 overflow-auto rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-2 font-mono text-[11px] leading-4 text-gray-700 dark:text-gray-300">
              {details.code}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
