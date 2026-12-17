import { useTranslation } from 'react-i18next';
import type { ChatPresetAction } from '../../types/chat';
import { PRESET_ACTIONS, PRESET_KEY } from '../../utils/chatPresets';
import { SparklesIcon } from './ChatIcons';
import { PRESET_ICON } from './presetIcons';

export interface ChatEmptyStateProps {
  /** Sends a preset; the suggestions are hidden without it (read-only session). */
  onPreset?: (action: ChatPresetAction) => void;
  disabled?: boolean;
}

/** First screen of a new session: what the assistant can do + four suggestions. */
export function ChatEmptyState({ onPreset, disabled = false }: ChatEmptyStateProps) {
  const { t } = useTranslation();
  return (
    <div className="flex-1 overflow-y-auto min-h-0 p-4 flex flex-col justify-center">
      <div className="text-center mb-4">
        <span className="inline-flex w-10 h-10 items-center justify-center rounded-xl bg-purple-50 text-purple-700 dark:bg-purple-500/10 dark:text-purple-300 mb-3">
          <SparklesIcon className="w-5 h-5" />
        </span>
        <h4 className="text-[15px] font-semibold text-gray-900 dark:text-gray-100">{t('chat.emptyState.title')}</h4>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('chat.emptyState.subtitle')}</p>
      </div>
      {onPreset && (
        <ul className="grid grid-cols-1 gap-2">
          {PRESET_ACTIONS.map((action) => {
            const Icon = PRESET_ICON[action];
            const key = PRESET_KEY[action];
            return (
              <li key={action}>
                <button
                  type="button"
                  onClick={() => onPreset(action)}
                  disabled={disabled}
                  className="card w-full flex items-start gap-3 p-3 text-left transition-colors hover:border-purple-300 hover:bg-purple-50/40 dark:hover:border-purple-500/40 dark:hover:bg-purple-500/5 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="inline-flex w-8 h-8 shrink-0 items-center justify-center rounded-md bg-purple-50 text-purple-700 dark:bg-purple-500/10 dark:text-purple-300">
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-gray-900 dark:text-gray-100">
                      {t(`chat.presets.${key}.label`)}
                    </span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      {t(`chat.presets.${key}.description`)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
