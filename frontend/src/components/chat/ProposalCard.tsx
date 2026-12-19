import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ImprovementStatus } from '../../types/chat';
import { diffHunks, lineDiff } from '../../utils/lineDiff';
import DiagramPreviewInline from '../DiagramPreviewInline';
import { ChatDiffView } from './ChatDiffView';
import { CheckCircleIcon, CheckIcon, ChevronDownIcon, CopyIcon, SparklesIcon, XCircleIcon } from './ChatIcons';

export interface ProposalCardProps {
  /** The proposed diagram code. */
  code: string;
  /** The diagram code in the editor right now (the change summary compares against it). */
  currentCode: string;
  diagramType: string;
  status?: ImprovementStatus;
  onApply?: () => void;
  onDiscard?: () => void;
  /** Apply again after it was applied or discarded (keeps the status). */
  onReapply?: () => void;
  onExpand?: () => void;
}

/** Product names of the diagram languages (not translated). */
const TYPE_LABEL: Record<string, string> = {
  mermaid: 'Mermaid',
  plantuml: 'PlantUML',
  d2: 'D2',
  dbml: 'DBML',
};

/** An AI-proposed diagram: preview, change summary against the editor, diff and actions. */
export function ProposalCard({
  code,
  currentCode,
  diagramType,
  status,
  onApply,
  onDiscard,
  onReapply,
  onExpand,
}: ProposalCardProps) {
  const { t } = useTranslation();
  const [showDiff, setShowDiff] = useState(false);
  const [copied, setCopied] = useState(false);
  const diffId = useId();

  const diff = useMemo(() => lineDiff(currentCode, code), [currentCode, code]);
  const hunks = useMemo(() => (showDiff ? diffHunks(diff.ops, 2) : []), [showDiff, diff]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard not available */
    }
  };

  const typeLabel = TYPE_LABEL[diagramType] ?? diagramType;
  const isPending = !status || status === 'pending';
  // Once applied, the editor holds this code: "same as current" adds nothing
  const showSummary = !(status === 'accepted' && diff.identical);

  return (
    <section
      aria-label={t('chat.proposal.title')}
      className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-gray-800">
        <span className="inline-flex w-5 h-5 shrink-0 items-center justify-center rounded-md bg-purple-50 text-purple-700 dark:bg-purple-500/10 dark:text-purple-300">
          <SparklesIcon className="w-3.5 h-3.5" />
        </span>
        <h4 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 truncate">{t('chat.proposal.title')}</h4>
        <span className="badge shrink-0">{typeLabel}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? t('chat.copied') : t('chat.copyCode')}
          title={copied ? t('chat.copied') : t('chat.copyCode')}
          className="btn btn-ghost btn-sm h-7! px-1.5! ml-auto"
        >
          {copied ? (
            <CheckIcon className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
          ) : (
            <CopyIcon className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Change summary + diff toggle */}
      {showSummary && (
        <div className="flex items-center gap-2 px-3 py-1.5 text-xs border-b border-gray-200 dark:border-gray-800">
          {diff.identical ? (
            <span className="text-gray-500 dark:text-gray-400">{t('chat.proposal.identical')}</span>
          ) : (
            <>
              <span
                className="font-mono tabular-nums"
                title={t('chat.proposal.changeSummary', { added: diff.added, removed: diff.removed })}
              >
                <span className="text-green-700 dark:text-green-400">+{diff.added}</span>
                <span className="text-gray-300 dark:text-gray-600"> / </span>
                <span className="text-red-600 dark:text-red-400">−{diff.removed}</span>
                <span className="sr-only">{t('chat.proposal.changeSummary', { added: diff.added, removed: diff.removed })}</span>
              </span>
              <span className="text-gray-500 dark:text-gray-400" aria-hidden="true">
                {t('chat.proposal.lines')}
              </span>
              <button
                type="button"
                onClick={() => setShowDiff((v) => !v)}
                aria-expanded={showDiff}
                aria-controls={diffId}
                className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-500/10 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50"
              >
                {showDiff ? t('chat.proposal.hideChanges') : t('chat.proposal.showChanges')}
                <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${showDiff ? 'rotate-180' : ''}`} />
              </button>
            </>
          )}
        </div>
      )}
      {showDiff && !diff.identical && (
        <div id={diffId} className="p-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50">
          <ChatDiffView hunks={hunks} />
        </div>
      )}

      {/* Preview */}
      <div className="p-2">
        <DiagramPreviewInline code={code} diagramType={diagramType} onExpand={onExpand} />
      </div>

      {/* Actions / status */}
      {isPending ? (
        <div className="flex items-center gap-2 px-3 pb-3">
          <button type="button" onClick={onApply} className="btn btn-primary btn-sm flex-1">
            {t('chat.proposal.apply')}
          </button>
          <button type="button" onClick={onDiscard} className="btn btn-secondary btn-sm flex-1">
            {t('chat.proposal.discard')}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5 px-3 py-2 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 text-xs">
          {status === 'accepted' ? (
            <>
              <CheckCircleIcon className="w-4 h-4 text-green-600 dark:text-green-400" />
              <span className="font-medium text-gray-700 dark:text-gray-300">{t('chat.proposal.applied')}</span>
            </>
          ) : (
            <>
              <XCircleIcon className="w-4 h-4 text-gray-400 dark:text-gray-500" />
              <span className="font-medium text-gray-500 dark:text-gray-400">{t('chat.proposal.discarded')}</span>
            </>
          )}
          {onReapply && !diff.identical && (
            <button
              type="button"
              onClick={onReapply}
              className="ml-auto rounded-md px-1.5 py-0.5 font-medium text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-500/10 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50"
            >
              {status === 'accepted' ? t('chat.proposal.reapply') : t('chat.proposal.applyAnyway')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export interface ProposalSkeletonProps {
  label: string;
}

/** Placeholder of the proposal card while the diagram is generated. */
export function ProposalSkeleton({ label }: ProposalSkeletonProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden"
    >
      <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-gray-800">
        <div className="w-5 h-5 rounded-md bg-gray-200 dark:bg-gray-800 animate-pulse" />
        <div className="h-3 w-32 rounded-sm bg-gray-200 dark:bg-gray-800 animate-pulse" />
      </div>
      <div className="p-2">
        <div className="h-40 rounded-lg bg-gray-100 dark:bg-gray-800/60 animate-pulse" />
      </div>
      <div className="flex gap-2 px-3 pb-3">
        <div className="h-8 flex-1 rounded-md bg-gray-200 dark:bg-gray-800 animate-pulse" />
        <div className="h-8 flex-1 rounded-md bg-gray-100 dark:bg-gray-800/60 animate-pulse" />
      </div>
    </div>
  );
}
