import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import PresentationIcon from './PresentationIcon';

interface PresentationDialogProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Element to focus when the dialog opens (defaults to the first focusable one). */
  initialFocus?: React.RefObject<HTMLElement | null>;
  className?: string;
}

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Modal layer over the presentation (overview, shortcuts). Always dark — the
 * `dark` class switches the design-system classes inside to their dark variant
 * whatever the app theme. Escape closes it, Tab stays inside, and focus goes
 * back to where it was on close.
 */
export default function PresentationDialog({ title, onClose, children, initialFocus, className = '' }: PresentationDialogProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    (initialFocus?.current ?? panelRef.current?.querySelector<HTMLElement>(FOCUSABLE))?.focus();
    return () => previous?.focus?.();
  }, [initialFocus]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Keep the presentation's own shortcuts from acting behind the dialog.
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="dark fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/70"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className={`card flex flex-col max-h-full w-full shadow-lg ring-1 ring-white/10 text-gray-100 ${className}`}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-800 shrink-0">
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="btn btn-ghost btn-sm px-2!">
            <PresentationIcon name="close" className="w-4 h-4" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
