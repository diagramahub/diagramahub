import type { ComponentType } from 'react';
import type { ChatPresetAction } from '../../types/chat';
import { AdjustmentsIcon, LightBulbIcon, SwatchIcon, WrenchIcon } from './ChatIcons';

/** Icon of each preset action (empty-state cards and compact chips). */
export const PRESET_ICON: Record<ChatPresetAction, ComponentType<{ className?: string }>> = {
  explain: LightBulbIcon,
  improve_ui: SwatchIcon,
  improve_process: AdjustmentsIcon,
  fix: WrenchIcon,
};
