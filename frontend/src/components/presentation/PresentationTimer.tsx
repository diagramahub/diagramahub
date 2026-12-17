import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatElapsed } from '../../utils/presentation';

interface PresentationTimerProps {
  /** Epoch ms the count started from. */
  startedAt: number;
  onReset: () => void;
  className?: string;
}

/** Elapsed presenting time (mm:ss); clicking it starts over. */
export default function PresentationTimer({ startedAt, onReset, className = '' }: PresentationTimerProps) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);

  const elapsed = formatElapsed(now - startedAt);
  return (
    <button
      type="button"
      onClick={onReset}
      aria-label={t('presentation.timerReset', { time: elapsed })}
      title={t('presentation.timerResetHint')}
      className={`btn btn-ghost btn-sm px-2! font-mono tabular-nums text-xs ${className}`}
    >
      {elapsed}
    </button>
  );
}
