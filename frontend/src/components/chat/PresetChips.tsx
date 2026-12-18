import { useTranslation } from 'react-i18next';
import type { ChatPresetAction } from '../../types/chat';
import { PRESET_ACTIONS, PRESET_KEY } from '../../utils/chatPresets';
import { PRESET_ICON } from './presetIcons';

export interface PresetChipsProps {
  onPreset: (action: ChatPresetAction) => void;
  disabled?: boolean;
}

/** Compact row of the preset actions, above the chat input once the chat has messages. */
export function PresetChips({ onPreset, disabled = false }: PresetChipsProps) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('chat.quickActionsLabel')} className="flex gap-1 px-2 pt-2 overflow-x-auto scrollbar-hide">
      {PRESET_ACTIONS.map((action) => {
        const Icon = PRESET_ICON[action];
        // Short label on the chip so the four fit the panel; the full name is
        // what assistive tech reads and what the tooltip shows.
        const label = t(`chat.presets.${PRESET_KEY[action]}.label`);
        return (
          <button
            key={action}
            type="button"
            onClick={() => onPreset(action)}
            disabled={disabled}
            aria-label={label}
            title={`${label}: ${t(`chat.presets.${PRESET_KEY[action]}.description`)}`}
            className="btn btn-ghost btn-sm h-7! px-2! text-xs! shrink-0"
          >
            <Icon className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
            {t(`chat.presets.${PRESET_KEY[action]}.short`)}
          </button>
        );
      })}
    </div>
  );
}
