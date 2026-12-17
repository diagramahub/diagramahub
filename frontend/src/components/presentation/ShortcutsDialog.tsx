import { useTranslation } from 'react-i18next';
import PresentationDialog from './PresentationDialog';

type Row = { keys: string[]; label: string };

/** Keyboard shortcuts of the presentation (opened with `?`), grouped by what they do. */
export default function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const k = (name: string) => t(`presentation.keyCaps.${name}`);
  const sections: { title: string; rows: Row[] }[] = [
    {
      title: t('presentation.keyGroups.navigate'),
      rows: [
        { keys: ['→', k('space'), k('pageDown')], label: t('presentation.keys.next') },
        { keys: ['←', k('shiftSpace'), k('backspace'), k('pageUp')], label: t('presentation.keys.previous') },
        { keys: [k('home'), k('end')], label: t('presentation.keys.firstLast') },
        { keys: ['G'], label: t('presentation.keys.overview') },
      ],
    },
    {
      title: t('presentation.keyGroups.draw'),
      rows: [
        { keys: ['P'], label: t('presentation.ink.tools.pen') },
        { keys: ['H'], label: t('presentation.ink.tools.highlighter') },
        { keys: ['L'], label: t('presentation.ink.tools.laser') },
        { keys: ['E'], label: t('presentation.ink.tools.eraser') },
        { keys: [k('undo')], label: t('presentation.ink.undo') },
        { keys: ['C'], label: t('presentation.ink.clear') },
        { keys: [k('escape')], label: t('presentation.keys.stopDrawing') },
      ],
    },
    {
      title: t('presentation.keyGroups.view'),
      rows: [
        { keys: ['D'], label: t('presentation.keys.description') },
        { keys: ['+', '−', '0'], label: t('presentation.keys.zoom') },
        { keys: ['T'], label: t('presentation.keys.timer') },
        { keys: ['B', '.'], label: t('presentation.keys.blackout') },
        { keys: ['F'], label: t('presentation.keys.fullscreen') },
        { keys: ['?'], label: t('presentation.keys.help') },
        { keys: [k('escape')], label: t('presentation.keys.exit') },
      ],
    },
  ];

  return (
    <PresentationDialog title={t('presentation.shortcuts')} onClose={onClose} className="max-w-2xl">
      <div className="grid gap-x-8 gap-y-4 px-4 py-3 sm:grid-cols-2">
        {sections.map((section) => (
          <section key={section.title} className={section.rows.length > 5 ? 'sm:row-span-2' : ''}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-purple-300">{section.title}</h3>
            <dl className="space-y-2 text-sm">
              {section.rows.map((row) => (
                <div key={`${section.title}-${row.label}`} className="flex items-start justify-between gap-4">
                  <dt className="text-gray-300">{row.label}</dt>
                  <dd className="flex flex-wrap justify-end gap-1">
                    {row.keys.map((key) => (
                      <kbd
                        key={key}
                        className="px-1.5 py-0.5 rounded-md border border-gray-700 bg-gray-800 text-[11px] font-mono text-gray-200 whitespace-nowrap"
                      >
                        {key}
                      </kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="px-4 pb-4 text-xs text-gray-400">{t('presentation.swipeHint')}</p>
    </PresentationDialog>
  );
}
