import { useTranslation } from 'react-i18next';
import { MarkdownPreview } from '../MarkdownPreview';
import { DESCRIPTION_FONT_SIZES, type DescriptionPosition } from '../../utils/presentationPrefs';
import PresentationIcon from './PresentationIcon';

interface DescriptionPanelProps {
  text: string;
  position: DescriptionPosition;
  onPosition: (position: DescriptionPosition) => void;
  size: number;
  onSize: (size: number) => void;
  onClose: () => void;
}

/**
 * The slide's description, beside the diagram or below it. Below suits an
 * audience reading along (wide lines, centered); beside suits the presenter.
 */
export default function DescriptionPanel({ text, position, onPosition, size, onSize, onClose }: DescriptionPanelProps) {
  const { t } = useTranslation();
  const bottom = position === 'bottom';
  const small = 'btn btn-ghost btn-sm px-2! aria-pressed:bg-gray-800 aria-pressed:text-purple-300';

  return (
    <aside
      aria-label={t('presentation.description.title')}
      className={`dark shrink-0 flex flex-col border-white/10 max-h-[40vh] border-t ${
        bottom ? 'md:max-h-[35vh]' : 'md:max-h-none md:w-96 md:border-t-0 md:border-l'
      }`}
    >
      <div className="flex items-center gap-1 px-3 pt-2">
        <h2 className="flex-1 text-xs font-semibold uppercase tracking-wide text-gray-400">{t('presentation.description.title')}</h2>
        <button
          type="button"
          onClick={() => onSize(size - 1)}
          disabled={size <= 0}
          aria-label={t('presentation.description.smaller')}
          title={t('presentation.description.smaller')}
          className={`${small} text-xs`}
        >
          A−
        </button>
        <button
          type="button"
          onClick={() => onSize(size + 1)}
          disabled={size >= DESCRIPTION_FONT_SIZES.length - 1}
          aria-label={t('presentation.description.larger')}
          title={t('presentation.description.larger')}
          className={`${small} text-sm`}
        >
          A+
        </button>
        <span className="mx-1 h-5 w-px bg-white/10" aria-hidden="true" />
        {/* Below the md breakpoint the panel always sits under the slide, so the choice is hidden. */}
        <div role="group" aria-label={t('presentation.description.position')} className="hidden md:flex items-center">
          <button
            type="button"
            onClick={() => onPosition('side')}
            aria-pressed={!bottom}
            aria-label={t('presentation.description.side')}
            title={t('presentation.description.side')}
            className={small}
          >
            <PresentationIcon name="panelSide" className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onPosition('bottom')}
            aria-pressed={bottom}
            aria-label={t('presentation.description.bottom')}
            title={t('presentation.description.bottom')}
            className={small}
          >
            <PresentationIcon name="panelBottom" className="w-4 h-4" />
          </button>
        </div>
        <button type="button" onClick={onClose} aria-label={t('presentation.description.hide')} title={`${t('presentation.description.hide')} (D)`} className={small}>
          <PresentationIcon name="close" className="w-4 h-4" />
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto px-4 pb-4 pt-2">
        <MarkdownPreview
          tone="invert"
          className={bottom ? 'md:max-w-4xl md:mx-auto' : ''}
          style={{ fontSize: DESCRIPTION_FONT_SIZES[size] }}
        >
          {text}
        </MarkdownPreview>
      </div>
    </aside>
  );
}
