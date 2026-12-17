import { useTranslation } from 'react-i18next';
import type { TitleSlide } from '../../utils/presentation';

interface TitleSlideViewProps {
  slide: TitleSlide;
  /** Display name (the root section has no name of its own). */
  title: string;
  projectName: string;
}

/** Opening and section slides: a big title on the dark stage. */
export default function TitleSlideView({ slide, title, projectName }: TitleSlideViewProps) {
  const { t } = useTranslation();
  const diagrams = t('common.counts.diagrams', { count: slide.diagramCount });
  const kicker =
    slide.variant === 'project' ? t('presentation.projectKicker')
      : slide.variant === 'folder' ? projectName
        : slide.variant === 'section' ? t('presentation.folderKicker')
          : t('presentation.kindSection');
  const meta =
    slide.variant === 'project' && slide.folderCount > 0
      ? `${diagrams} · ${t('common.counts.folders', { count: slide.folderCount })}`
      : diagrams;

  return (
    <section className="max-w-4xl px-8 text-center">
      {slide.variant === 'project' && slide.emoji && (
        <p className="text-6xl mb-6" aria-hidden="true">{slide.emoji}</p>
      )}
      <p className="text-sm font-medium uppercase tracking-wider text-purple-300">{kicker}</p>
      <h2 className="mt-3 flex items-center justify-center gap-4 text-4xl md:text-6xl font-semibold tracking-tight text-white wrap-break-word">
        {slide.folder && (
          // Folder colors are user-picked hex values, so they can't be Tailwind classes.
          <span className="w-4 h-4 md:w-5 md:h-5 rounded-full shrink-0" style={{ backgroundColor: slide.folder.color }} aria-hidden="true" />
        )}
        <span className="min-w-0">{title}</span>
      </h2>
      <p className="mt-5 text-base md:text-lg text-gray-400">{meta}</p>
    </section>
  );
}
