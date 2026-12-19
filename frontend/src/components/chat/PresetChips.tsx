import { useTranslation } from 'react-i18next';
import type { ChatPresetAction } from '../../types/chat';
import { PRESET_ACTIONS, PRESET_KEY } from '../../utils/chatPresets';
import { PRESET_ICON } from './presetIcons';

export interface PresetChipsProps {
  onPreset: (action: ChatPresetAction) => void;
  disabled?: boolean;
}

/**
 * Compact row of the preset actions, above the chat input once the chat has
 * messages. Full labels: one row when the panel is wide enough, otherwise a
 * tidy 2×2 grid (never an action cut off or left alone on a second line).
 */
export function PresetChips({ onPreset, disabled = false }: PresetChipsProps) {
  const { t } = useTranslation();
  return (
    <div className="@container px-2 pt-2">
    <div
      role="group"
      aria-label={t('chat.quickActionsLabel')}
      className="grid grid-cols-2 gap-0.5 @[27rem]:flex @[27rem]:flex-wrap"
    >
      {PRESET_ACTIONS.map((action) => {
        const Icon = PRESET_ICON[action];
        const label = t(`chat.presets.${PRESET_KEY[action]}.label`);
        return (
          <button
            key={action}
            type="button"
            onClick={() => onPreset(action)}
            disabled={disabled}
            title={t(`chat.presets.${PRESET_KEY[action]}.description`)}
            className="btn btn-ghost btn-sm h-7! px-1.5! gap-1! text-xs! justify-start! min-w-0"
          >
            <Icon className="w-3.5 h-3.5 shrink-0 text-purple-600 dark:text-purple-400" />
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </div>
    </div>
  );
}
