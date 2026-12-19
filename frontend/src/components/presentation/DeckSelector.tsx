import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { SlideFolder } from '../../utils/presentation';
import PresentationIcon from './PresentationIcon';

interface DeckSelectorProps {
  projectName: string;
  /** Diagrams in the whole project. */
  projectCount: number;
  folders: (SlideFolder & { count: number })[];
  /** Folder being presented, or null for the whole project. */
  folderId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (folderId: string | null) => void;
}

/** Header dropdown to switch between presenting the whole project and one folder. */
export default function DeckSelector({ projectName, projectCount, folders, folderId, open, onOpenChange, onSelect }: DeckSelectorProps) {
  const { t } = useTranslation();
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const current = folders.find((f) => f.id === folderId);

  const items: { id: string | null; name: string; count: number; color?: string }[] = [
    { id: null, name: t('presentation.wholeProject'), count: projectCount },
    ...folders.map((f) => ({ id: f.id, name: f.name, count: f.count, color: f.color })),
  ];

  // Focus the selected option on open; close on an outside click.
  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    (menu?.querySelector<HTMLElement>('[aria-checked="true"]') ?? menu?.querySelector<HTMLElement>('[role="menuitemradio"]'))?.focus();
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) onOpenChange(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [open, onOpenChange]);

  const close = (refocus: boolean) => {
    onOpenChange(false);
    if (refocus) buttonRef.current?.focus();
  };

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    // The presentation's shortcuts must not fire while choosing.
    e.stopPropagation();
    const options = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const index = options.indexOf(document.activeElement as HTMLElement);
    const moveTo = (i: number) => options[(i + options.length) % options.length]?.focus();
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); moveTo(index + 1); break;
      case 'ArrowUp': e.preventDefault(); moveTo(index - 1); break;
      case 'Home': e.preventDefault(); moveTo(0); break;
      case 'End': e.preventDefault(); moveTo(options.length - 1); break;
      case 'Escape': e.preventDefault(); close(true); break;
      case 'Tab': close(false); break;
    }
  };

  return (
    <div className="relative min-w-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${t('presentation.chooseDeck')}: ${current ? current.name : projectName}`}
        title={t('presentation.chooseDeck')}
        className="btn btn-ghost btn-sm h-6 px-1.5 -ml-1.5 max-w-full text-xs"
      >
        {current ? (
          // Folder colors are user-picked hex values, so they can't be Tailwind classes.
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: current.color }} aria-hidden="true" />
        ) : (
          <PresentationIcon name="project" className="w-3.5 h-3.5" />
        )}
        <span className="truncate">{current ? current.name : projectName}</span>
        <PresentationIcon name="chevronDown" className="w-3 h-3" />
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={t('presentation.chooseDeck')}
          onKeyDown={onMenuKeyDown}
          className="absolute left-0 top-full z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] max-h-[60vh] overflow-y-auto py-1 rounded-xl border border-gray-800 bg-gray-900 shadow-lg"
        >
          {items.map((item, i) => {
            const checked = item.id === folderId;
            return (
              <div key={item.id ?? 'project'}>
                {i === 1 && (
                  <p className="px-3 pt-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-gray-500" role="presentation">
                    {t('presentation.folders')}
                  </p>
                )}
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={checked}
                  tabIndex={-1}
                  onClick={() => {
                    close(true);
                    if (!checked) onSelect(item.id);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-[13px] text-gray-200 hover:bg-gray-800 focus:outline-hidden focus:bg-gray-800"
                >
                  {item.id ? (
                    <span className="w-2 h-2 mx-0.75 rounded-full shrink-0" style={{ backgroundColor: item.color }} aria-hidden="true" />
                  ) : (
                    <PresentationIcon name="project" className="w-3.5 h-3.5 text-gray-400" />
                  )}
                  <span className="truncate">{item.name}</span>
                  <span className="ml-auto pl-2 text-[11px] tabular-nums text-gray-500">
                    {t('common.counts.diagrams', { count: item.count })}
                  </span>
                  <span className="w-3.5 shrink-0">
                    {checked && <PresentationIcon name="check" className="w-3.5 h-3.5 text-purple-400" />}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
