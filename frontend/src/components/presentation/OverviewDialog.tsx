import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { Slide } from '../../utils/presentation';
import PresentationDialog from './PresentationDialog';

/** Short engine labels, as in the file browser (format identifiers, not copy). */
const TYPE_LABELS: Record<string, string> = { mermaid: 'MMD', plantuml: 'PUML', d2: 'D2', dbml: 'DBML', freehand: 'DRAW' };

interface OverviewDialogProps {
  slides: Slide[];
  currentIndex: number;
  /** Display name of a title slide (its variant decides the copy). */
  titleOf: (slide: Slide) => string;
  onJump: (index: number) => void;
  onClose: () => void;
}

/** Grid of every slide (key `G`): arrows move, Enter jumps, Escape closes. */
export default function OverviewDialog({ slides, currentIndex, titleOf, onJump, onClose }: OverviewDialogProps) {
  const { t } = useTranslation();
  const gridRef = useRef<HTMLOListElement>(null);
  const currentRef = useRef<HTMLButtonElement>(null);

  const focusCard = (index: number) => {
    const cards = gridRef.current?.querySelectorAll<HTMLButtonElement>('button[data-slide-index]');
    if (!cards || cards.length === 0) return;
    const card = cards[Math.max(0, Math.min(cards.length - 1, index))];
    card.focus();
    card.scrollIntoView({ block: 'nearest' });
  };

  const onGridKeyDown = (e: React.KeyboardEvent) => {
    const index = Number((e.target as HTMLElement).dataset.slideIndex);
    if (Number.isNaN(index) || !gridRef.current) return;
    // Columns of the responsive grid, to move up and down a row.
    const columns = getComputedStyle(gridRef.current).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      ArrowDown: index + columns,
      ArrowUp: index - columns,
      Home: 0,
      End: slides.length - 1,
    };
    if (e.key in moves) {
      e.preventDefault();
      focusCard(moves[e.key]);
    }
  };

  return (
    <PresentationDialog
      title={t('presentation.overview')}
      onClose={onClose}
      initialFocus={currentRef}
      className="max-w-5xl h-full"
    >
      <ol
        ref={gridRef}
        onKeyDown={onGridKeyDown}
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 p-4"
      >
        {slides.map((slide, index) => {
          const isCurrent = index === currentIndex;
          const isTitle = slide.kind === 'title';
          const typeLabel = isTitle
            ? t(slide.variant === 'section' || slide.variant === 'root' ? 'presentation.kindSection' : 'presentation.kindCover')
            : TYPE_LABELS[slide.diagram.diagram_type] ?? slide.diagram.diagram_type.toUpperCase();
          return (
            <li key={slide.key}>
              <button
                ref={isCurrent ? currentRef : undefined}
                type="button"
                data-slide-index={index}
                onClick={() => onJump(index)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`w-full h-28 flex flex-col text-left rounded-xl border p-3 transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500 ${
                  isCurrent
                    ? 'border-purple-500 bg-purple-500/10'
                    : isTitle
                      ? 'border-gray-800 bg-gray-950 hover:border-gray-600'
                      : 'border-gray-800 bg-gray-800/40 hover:border-gray-600'
                }`}
              >
                <span className="flex items-center justify-between gap-2 text-[11px] text-gray-400">
                  <span className="tabular-nums">{index + 1}</span>
                  <span className={`px-1.5 rounded-md text-[10px] font-semibold leading-4 ${isTitle ? 'bg-purple-500/15 text-purple-300' : 'bg-gray-700 text-gray-200'}`}>
                    {typeLabel}
                  </span>
                </span>
                <span className={`mt-1.5 line-clamp-2 text-sm ${isTitle ? 'font-semibold text-white' : 'font-medium text-gray-100'}`}>
                  {titleOf(slide)}
                </span>
                {slide.kind === 'diagram' && slide.folder && (
                  <span className="mt-auto flex items-center gap-1.5 min-w-0 text-[11px] text-gray-400">
                    {/* Folder colors are user-picked hex values, so they can't be Tailwind classes. */}
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: slide.folder.color }} aria-hidden="true" />
                    <span className="truncate">{slide.folder.name}</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </PresentationDialog>
  );
}
