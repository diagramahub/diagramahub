import { useTranslation } from 'react-i18next';
import DiagramPreview from './DiagramPreview';
import { ExpandIcon } from './chat/ChatIcons';

interface DiagramPreviewInlineProps {
  code: string;
  diagramType: string;
  /** Opens the large preview; the expand button is hidden without it. */
  onExpand?: () => void;
  /** Height of the preview (Tailwind class). */
  heightClass?: string;
}

/**
 * Compact rendered preview of a diagram inside the chat (pan/zoom enabled),
 * with an always-visible button to open it in the large preview.
 */
export default function DiagramPreviewInline({
  code,
  diagramType,
  onExpand,
  heightClass = 'h-56',
}: DiagramPreviewInlineProps) {
  const { t } = useTranslation();

  return (
    <div className={`relative ${heightClass}`}>
      <DiagramPreview code={code} diagramType={diagramType} />
      {onExpand && (
        <button
          type="button"
          onClick={onExpand}
          aria-label={t('chat.preview.expand')}
          title={t('chat.preview.expand')}
          className="btn btn-secondary btn-sm h-7! px-1.5! absolute top-2 right-2"
        >
          <ExpandIcon className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
