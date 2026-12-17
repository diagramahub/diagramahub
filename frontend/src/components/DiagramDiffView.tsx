/**
 * Review an AI fix before applying it: explanation plus a unified line diff of
 * the changed hunks (Myers diff, so one inserted line no longer marks every line
 * after it as "modified", as the old index-by-index comparison did).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { diffHunks, lineDiff, type DiffOpType } from '../utils/lineDiff';

interface DiagramDiffViewProps {
  originalCode: string;
  correctedCode: string;
  explanation: string;
  changesSummary: string;
  diagramType?: string;
  onApply: () => void;
  onCancel: () => void;
}

const ROW: Record<DiffOpType, string> = {
  equal: 'text-gray-700 dark:text-gray-300',
  add: 'bg-green-50 text-green-900 dark:bg-green-500/10 dark:text-green-200',
  remove: 'bg-red-50 text-red-900 dark:bg-red-500/10 dark:text-red-200',
};
const SIGN: Record<DiffOpType, string> = { equal: ' ', add: '+', remove: '−' };

export const DiagramDiffView: React.FC<DiagramDiffViewProps> = ({
  originalCode,
  correctedCode,
  explanation,
  changesSummary,
  onApply,
  onCancel,
}) => {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  const applyRef = useRef<HTMLButtonElement>(null);
  const diff = useMemo(() => lineDiff(originalCode, correctedCode), [originalCode, correctedCode]);
  const hunks = useMemo(
    () => diffHunks(diff.ops, showAll ? Number.MAX_SAFE_INTEGER : 3),
    [diff.ops, showAll],
  );

  useEffect(() => {
    applyRef.current?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={onCancel}
        className="absolute inset-0 bg-black/50 cursor-default"
        tabIndex={-1}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="diff-view-title"
        className="relative bg-white dark:bg-gray-900 rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/10 max-w-4xl w-full max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-gray-200 dark:border-gray-800">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 id="diff-view-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              {t('editor.diffView.title')}
            </h2>
            {!diff.identical && (
              <span className="inline-flex items-center gap-2 text-xs font-mono">
                <span className="text-green-700 dark:text-green-400">+{diff.added}</span>
                <span className="text-red-700 dark:text-red-400">−{diff.removed}</span>
              </span>
            )}
          </div>
          {changesSummary && (
            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{changesSummary}</p>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 space-y-4">
          {explanation && (
            <div className="rounded-xl bg-purple-50 dark:bg-purple-500/10 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-purple-700 dark:text-purple-300 mb-1">
                {t('editor.diffView.explanation')}
              </h3>
              <p className="text-sm text-purple-900 dark:text-purple-200 whitespace-pre-wrap">{explanation}</p>
            </div>
          )}

          {diff.identical ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t('editor.diffView.identical')}</p>
          ) : (
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-gray-50 dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800 text-xs text-gray-500 dark:text-gray-400">
                <span>{t('editor.diffView.changes')}</span>
                <button
                  type="button"
                  onClick={() => setShowAll((all) => !all)}
                  className="font-medium text-purple-600 dark:text-purple-400 hover:underline rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50"
                >
                  {showAll ? t('editor.diffView.onlyChanges') : t('editor.diffView.showAll')}
                </button>
              </div>
              <div className="overflow-x-auto bg-white dark:bg-gray-950">
                <div className="min-w-max font-mono text-xs leading-6">
                  {hunks.map((hunk) => (
                    <div key={`${hunk.oldStart}-${hunk.newStart}`}>
                      {!showAll && (
                        <div className="px-3 bg-gray-50 dark:bg-gray-900 text-gray-400 dark:text-gray-500 select-none border-y border-gray-100 dark:border-gray-800">
                          @@ −{hunk.oldStart},{hunk.oldLines} +{hunk.newStart},{hunk.newLines} @@
                        </div>
                      )}
                      {hunk.ops.map((op, i) => (
                        <div key={i} className={`flex ${ROW[op.type]}`}>
                          <span className="w-10 shrink-0 text-right pr-2 text-gray-400 dark:text-gray-600 select-none tabular-nums">
                            {op.oldNumber ?? ''}
                          </span>
                          <span className="w-10 shrink-0 text-right pr-2 text-gray-400 dark:text-gray-600 select-none tabular-nums border-r border-gray-100 dark:border-gray-800">
                            {op.newNumber ?? ''}
                          </span>
                          <span className="w-6 shrink-0 text-center select-none" aria-hidden="true">
                            {SIGN[op.type]}
                          </span>
                          {op.type !== 'equal' && (
                            <span className="sr-only">
                              {op.type === 'add' ? t('editor.diffView.added') : t('editor.diffView.removed')}
                            </span>
                          )}
                          <span className="pr-4 whitespace-pre">{op.line || ' '}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 rounded-b-xl flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="btn btn-secondary">
            {t('common.cancel')}
          </button>
          <button ref={applyRef} type="button" onClick={onApply} className="btn btn-primary">
            {t('editor.diffView.apply')}
          </button>
        </div>
      </div>
    </div>
  );
};
