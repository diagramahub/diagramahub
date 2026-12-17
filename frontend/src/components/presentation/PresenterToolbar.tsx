import { useTranslation } from 'react-i18next';
import { INK_COLORS, PEN_SIZES, type InkTool } from '../../utils/presentationInk';
import type { PenSize } from '../../utils/presentationPrefs';
import PresentationIcon, { type PresentationIconName } from './PresentationIcon';

interface PresenterToolbarProps {
  index: number;
  total: number;
  onPrevious: () => void;
  onNext: () => void;
  onOverview: () => void;

  tool: InkTool;
  onTool: (tool: InkTool) => void;
  color: string;
  onColor: (color: string) => void;
  penSize: PenSize;
  onPenSize: (size: PenSize) => void;
  canUndo: boolean;
  onUndo: () => void;
  hasInk: boolean;
  onClear: () => void;

  hasDescription: boolean;
  descriptionShown: boolean;
  onToggleDescription: () => void;

  zoom: { enabled: boolean; value: number; min: number; max: number; onIn: () => void; onOut: () => void; onReset: () => void };
  className?: string;
}

const TOOLS: { id: InkTool; icon: PresentationIconName; key: string }[] = [
  { id: 'cursor', icon: 'cursor', key: 'Esc' },
  { id: 'pen', icon: 'pen', key: 'P' },
  { id: 'highlighter', icon: 'highlighter', key: 'H' },
  { id: 'laser', icon: 'laser', key: 'L' },
  { id: 'eraser', icon: 'eraser', key: 'E' },
];

const button = 'btn btn-ghost btn-sm px-2! aria-pressed:bg-purple-500/20 aria-pressed:text-purple-200';
const divider = <span className="mx-1 h-6 w-px shrink-0 bg-white/10" aria-hidden="true" />;

/**
 * Floating bar at the bottom of the stage: move between slides, draw over
 * them and show the description, all in one place. With the pen or the
 * highlighter on, a second row offers colors (and the pen's thickness).
 */
export default function PresenterToolbar(props: PresenterToolbarProps) {
  const { t } = useTranslation();
  const { tool, zoom } = props;
  const drawing = tool === 'pen' || tool === 'highlighter';

  return (
    <div className={`dark absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-2 max-w-[calc(100%-1rem)] ${props.className ?? ''}`}>
      {drawing && (
        <div
          role="group"
          aria-label={t('presentation.ink.color')}
          className="flex items-center gap-1 px-2 py-1.5 rounded-xl border border-gray-800 bg-gray-900/95 shadow-lg"
        >
          {INK_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => props.onColor(c.value)}
              aria-pressed={props.color === c.value}
              aria-label={t(`presentation.ink.colors.${c.id}`)}
              title={t(`presentation.ink.colors.${c.id}`)}
              className="w-7 h-7 rounded-full flex items-center justify-center focus-visible:outline-2 focus-visible:outline-purple-400 aria-pressed:ring-2 aria-pressed:ring-purple-400 aria-pressed:ring-offset-2 aria-pressed:ring-offset-gray-900"
            >
              <span className="w-5 h-5 rounded-full border border-white/30" style={{ backgroundColor: c.value }} />
            </button>
          ))}
          {tool === 'pen' && (
            <>
              {divider}
              {PEN_SIZES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => props.onPenSize(s.id)}
                  aria-pressed={props.penSize === s.id}
                  aria-label={t(`presentation.ink.sizes.${s.id}`)}
                  title={t(`presentation.ink.sizes.${s.id}`)}
                  className={`${button} w-8 justify-center`}
                >
                  <span className="rounded-full bg-current" style={{ width: s.px + 2, height: s.px + 2 }} />
                </button>
              ))}
            </>
          )}
        </div>
      )}

      <div
        role="toolbar"
        aria-label={t('presentation.toolbar')}
        className="flex items-center gap-0.5 p-1 rounded-xl border border-gray-800 bg-gray-900/95 shadow-lg overflow-x-auto max-w-full"
      >
        <button
          type="button"
          onClick={props.onPrevious}
          disabled={props.index === 0}
          aria-label={t('presentation.previous')}
          title={`${t('presentation.previous')} (←)`}
          className={button}
        >
          <PresentationIcon name="previous" className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={props.onOverview}
          aria-label={`${t('presentation.overview')}: ${t('presentation.counter', { current: props.index + 1, total: props.total })}`}
          title={`${t('presentation.overview')} (G)`}
          className="btn btn-ghost btn-sm px-2! gap-1.5 font-mono tabular-nums text-xs"
        >
          <PresentationIcon name="grid" className="w-4 h-4" />
          {props.index + 1} / {props.total}
        </button>
        <button
          type="button"
          onClick={props.onNext}
          disabled={props.index === props.total - 1}
          aria-label={t('presentation.next')}
          title={`${t('presentation.next')} (→)`}
          className={button}
        >
          <PresentationIcon name="next" className="w-4 h-4" />
        </button>

        {divider}

        {TOOLS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => props.onTool(item.id === tool && item.id !== 'cursor' ? 'cursor' : item.id)}
            aria-pressed={tool === item.id}
            aria-label={t(`presentation.ink.tools.${item.id}`)}
            title={`${t(`presentation.ink.tools.${item.id}`)} (${item.key})`}
            // The laser follows a hovering mouse; on a phone it only adds width.
            className={item.id === 'laser' ? `${button} hidden sm:inline-flex` : button}
          >
            <PresentationIcon name={item.icon} className="w-4 h-4" />
            {item.id !== 'cursor' && drawing && item.id === tool && (
              <span className="w-2 h-2 rounded-full -ml-0.5" style={{ backgroundColor: props.color }} aria-hidden="true" />
            )}
          </button>
        ))}
        <button
          type="button"
          onClick={props.onUndo}
          disabled={!props.canUndo}
          aria-label={t('presentation.ink.undo')}
          title={`${t('presentation.ink.undo')} (Ctrl/⌘+Z)`}
          className={button}
        >
          <PresentationIcon name="undo" className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={props.onClear}
          disabled={!props.hasInk}
          aria-label={t('presentation.ink.clear')}
          title={`${t('presentation.ink.clear')} (C)`}
          className={button}
        >
          <PresentationIcon name="trash" className="w-4 h-4" />
        </button>

        {divider}

        <button
          type="button"
          onClick={props.onToggleDescription}
          aria-pressed={props.descriptionShown}
          aria-label={props.descriptionShown ? t('presentation.description.hide') : t('presentation.description.show')}
          title={`${props.descriptionShown ? t('presentation.description.hide') : t('presentation.description.show')} (D)${
            props.hasDescription ? '' : ` · ${t('presentation.description.none')}`
          }`}
          className={`${button} relative gap-1.5`}
        >
          <PresentationIcon name="description" className="w-4 h-4" />
          <span className="hidden sm:inline text-xs">{t('presentation.description.title')}</span>
          {props.hasDescription && !props.descriptionShown && (
            <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-purple-400" aria-hidden="true" />
          )}
        </button>

        {zoom.enabled && (
          <div role="group" aria-label={t('presentation.zoom')} className="hidden sm:flex items-center">
            {divider}
            <button
              type="button"
              onClick={zoom.onOut}
              disabled={zoom.value <= zoom.min}
              aria-label={t('presentation.zoomOut')}
              title={`${t('presentation.zoomOut')} (−)`}
              className={button}
            >
              <PresentationIcon name="zoomOut" className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={zoom.onReset}
              disabled={zoom.value === 1}
              aria-label={t('presentation.zoomReset')}
              title={`${t('presentation.zoomReset')} (0)`}
              className="btn btn-ghost btn-sm px-1! min-w-12 font-mono tabular-nums text-xs disabled:opacity-100"
            >
              {Math.round(zoom.value * 100)}%
            </button>
            <button
              type="button"
              onClick={zoom.onIn}
              disabled={zoom.value >= zoom.max}
              aria-label={t('presentation.zoomIn')}
              title={`${t('presentation.zoomIn')} (+)`}
              className={button}
            >
              <PresentationIcon name="zoomIn" className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
