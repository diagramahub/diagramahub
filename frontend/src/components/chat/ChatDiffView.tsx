import { useTranslation } from 'react-i18next';
import type { DiffHunk } from '../../utils/lineDiff';

export interface ChatDiffViewProps {
  hunks: DiffHunk[];
  /** Extra classes for the scroll container (e.g. a max height). */
  className?: string;
}

const ROW: Record<'equal' | 'add' | 'remove', string> = {
  equal: 'text-gray-600 dark:text-gray-400',
  add: 'bg-green-50 text-green-800 dark:bg-green-500/10 dark:text-green-300',
  remove: 'bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-300',
};

const SIGN: Record<'equal' | 'add' | 'remove', string> = { equal: ' ', add: '+', remove: '−' };

/** Unified line diff: only the changed hunks, with their context lines. */
export function ChatDiffView({ hunks, className = 'max-h-56' }: ChatDiffViewProps) {
  const { t } = useTranslation();
  return (
    <div
      role="region"
      aria-label={t('chat.diff.label')}
      tabIndex={0}
      className={`overflow-auto rounded-md border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 font-mono text-[11px] leading-5 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50 ${className}`}
    >
      {hunks.map((hunk) => (
        <div key={`${hunk.oldStart}-${hunk.newStart}`} className="min-w-max">
          <div className="px-2 bg-gray-50 dark:bg-gray-900 text-gray-400 dark:text-gray-500 select-none border-y border-gray-100 dark:border-gray-800 first:border-t-0">
            @@ −{hunk.oldStart},{hunk.oldLines} +{hunk.newStart},{hunk.newLines} @@
          </div>
          {hunk.ops.map((op, i) => (
            <div key={i} className={`flex ${ROW[op.type]}`}>
              <span className="w-4 shrink-0 text-center select-none opacity-70" aria-hidden="true">
                {SIGN[op.type]}
              </span>
              {op.type !== 'equal' && (
                <span className="sr-only">{op.type === 'add' ? t('chat.diff.added') : t('chat.diff.removed')}</span>
              )}
              <span className="pr-3 whitespace-pre">{op.line || ' '}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
