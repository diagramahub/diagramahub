import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StreamProgress } from '../../types/streaming';
import { MAX_FIX_ATTEMPTS, isCodeReply, statusKey, stepperSteps } from '../../utils/streamProgress';
import { CheckIcon, SpinnerIcon, StopIcon } from './ChatIcons';

export interface StreamingStatusProps {
  progress: StreamProgress;
  /** Epoch ms when the request started; drives the elapsed counter. */
  startedAt: number | null;
  /** Stops the generation; the button is hidden without it. */
  onStop?: () => void;
}

/** Seconds since `startedAt`, ticking once per second. */
function useElapsedSeconds(startedAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);
  return startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
}

/**
 * Live status of a reply in progress: current step + elapsed time + Stop, and
 * for diagram replies a step progression (Thinking → Generating → Validating → Done).
 */
export function StreamingStatus({ progress, startedAt, onStop }: StreamingStatusProps) {
  const { t } = useTranslation();
  const seconds = useElapsedSeconds(startedAt);
  const key = statusKey(progress);
  const fixParams = { attempt: Math.max(1, progress.attempt), max: MAX_FIX_ATTEMPTS };
  const statusLabel = t(`chat.steps.${key}`, fixParams);
  const showStepper = isCodeReply(progress);
  const done = key === 'done';

  return (
    <div className="w-full">
      {/* Announced to screen readers when the step changes (not the counter) */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {statusLabel}
      </p>

      <div className="flex items-center gap-2 text-xs min-h-7">
        <span className="flex items-center gap-2 min-w-0" aria-hidden="true">
          <span className="text-purple-600 dark:text-purple-400 shrink-0">
            {done ? <CheckIcon className="w-3.5 h-3.5" /> : <SpinnerIcon className="w-3.5 h-3.5" />}
          </span>
          <span className="font-medium text-gray-700 dark:text-gray-300 truncate">{statusLabel}</span>
          <span className="tabular-nums text-gray-400 dark:text-gray-500 shrink-0">{t('chat.elapsed', { seconds })}</span>
        </span>
        {onStop && !done && (
          <button type="button" onClick={onStop} className="btn btn-secondary btn-sm h-7! px-2! ml-auto shrink-0">
            <StopIcon className="w-3 h-3" />
            {t('chat.stop')}
          </button>
        )}
      </div>

      {showStepper && (
        <ol className="mt-3 flex items-start" aria-hidden="true">
          {stepperSteps(progress).map((step, index) => {
            const label =
              step.id === 'validating' && progress.step === 'fixing'
                ? t('chat.stepper.fixing', fixParams)
                : t(`chat.stepper.${step.id}`);
            return (
              <li key={step.id} className="relative flex-1 flex flex-col items-center text-center min-w-0">
                {index > 0 && (
                  <span
                    className={`absolute top-2.5 right-1/2 w-full h-px -translate-y-1/2 ${
                      step.status === 'pending' ? 'bg-gray-200 dark:bg-gray-800' : 'bg-purple-600 dark:bg-purple-500'
                    }`}
                  />
                )}
                <span
                  className={`relative z-10 flex w-5 h-5 items-center justify-center rounded-full text-[10px] font-semibold ${
                    step.status === 'complete'
                      ? 'bg-purple-600 text-white'
                      : step.status === 'active'
                        ? step.id === 'validating' && progress.step === 'fixing'
                          ? 'bg-amber-50 text-amber-600 ring-2 ring-amber-500 dark:bg-amber-500/10 dark:text-amber-400'
                          : 'bg-white text-purple-700 ring-2 ring-purple-600 dark:bg-gray-900 dark:text-purple-300 dark:ring-purple-500'
                        : 'bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500'
                  }`}
                >
                  {step.status === 'complete' ? (
                    <CheckIcon className="w-3 h-3" />
                  ) : step.status === 'active' ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span
                  className={`mt-1 px-0.5 text-[11px] leading-tight truncate max-w-full ${
                    step.status === 'pending'
                      ? 'text-gray-400 dark:text-gray-500'
                      : step.status === 'active'
                        ? 'font-medium text-gray-900 dark:text-gray-100'
                        : 'text-gray-600 dark:text-gray-400'
                  }`}
                >
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
