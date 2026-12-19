/**
 * Preset ("quick") actions of the AI chat: the prompt each one sends, and the
 * reverse lookup used to retry a persisted request with its original action.
 */
import type { TFunction } from 'i18next';
import type { ChatPresetAction } from '../types/chat';

export const PRESET_ACTIONS: readonly ChatPresetAction[] = ['explain', 'improve_ui', 'improve_process', 'fix'];

const PROMPT_KEYS: Record<ChatPresetAction, string> = {
  explain: 'chat.quickActions.explainPrompt',
  improve_ui: 'chat.quickActions.improveUiPrompt',
  improve_process: 'chat.quickActions.improveProcessPrompt',
  fix: 'chat.quickActions.fixPrompt',
};

/** i18n key segment of each action under `chat.presets` (label + description). */
export const PRESET_KEY: Record<ChatPresetAction, string> = {
  explain: 'explain',
  improve_ui: 'improveUi',
  improve_process: 'improveProcess',
  fix: 'fix',
};

/** The message a preset sends, in the UI language. */
export function presetPrompt(t: TFunction, action: ChatPresetAction): string {
  return t(PROMPT_KEYS[action]);
}

/**
 * The preset that produced a message, if its text is a preset prompt in any
 * UI language (the user may have switched language since).
 */
export function presetFromContent(
  t: TFunction,
  content: string,
  languages: readonly string[] = ['es', 'en'],
): ChatPresetAction | undefined {
  const text = content.trim();
  return PRESET_ACTIONS.find((action) =>
    [t(PROMPT_KEYS[action]), ...languages.map((lng) => t(PROMPT_KEYS[action], { lng }))].some(
      (prompt) => prompt.trim() === text,
    ),
  );
}
