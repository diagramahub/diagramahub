import { useTranslation } from 'react-i18next';
import PresentationDialog from './PresentationDialog';

/** Keyboard shortcuts of the presentation (opened with `?`). */
export default function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const k = (name: string) => t(`presentation.keyCaps.${name}`);
  const rows: { keys: string[]; label: string }[] = [
    { keys: ['→', k('space'), k('pageDown')], label: t('presentation.keys.next') },
    { keys: ['←', k('shiftSpace'), k('backspace'), k('pageUp')], label: t('presentation.keys.previous') },
    { keys: [k('home'), k('end')], label: t('presentation.keys.firstLast') },
    { keys: ['G'], label: t('presentation.keys.overview') },
    { keys: ['N'], label: t('presentation.keys.notes') },
    { keys: ['+', '−', '0'], label: t('presentation.keys.zoom') },
    { keys: ['T'], label: t('presentation.keys.timer') },
    { keys: ['B', '.'], label: t('presentation.keys.blackout') },
    { keys: ['F'], label: t('presentation.keys.fullscreen') },
    { keys: ['?'], label: t('presentation.keys.help') },
    { keys: [k('escape')], label: t('presentation.keys.exit') },
  ];

  return (
    <PresentationDialog title={t('presentation.shortcuts')} onClose={onClose} className="max-w-md">
      <dl className="px-4 py-3 space-y-2 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="flex items-start justify-between gap-4">
            <dt className="text-gray-300">{row.label}</dt>
            <dd className="flex flex-wrap justify-end gap-1">
              {row.keys.map((key) => (
                <kbd key={key} className="px-1.5 py-0.5 rounded-md border border-gray-700 bg-gray-800 text-[11px] font-mono text-gray-200">
                  {key}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="px-4 pb-4 text-xs text-gray-400">{t('presentation.swipeHint')}</p>
    </PresentationDialog>
  );
}
