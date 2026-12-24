import { escapeHtml } from './sanitize';

/** The app's warning triangle (same path as the error screens), as inline SVG. */
const WARNING_ICON_PATH =
  'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z';

export interface RenderErrorOptions {
  /** Small text for the conversion dialogs' previews. */
  compact?: boolean;
  /** Bold first line; the message then goes below it. */
  title?: string;
  /** Bullet list after the message. */
  hints?: string[];
  /** Amber box around it (the editor preview). */
  boxed?: boolean;
}

/**
 * HTML for "this diagram could not be drawn", written into a container that
 * otherwise holds the rendered SVG. Every piece of text is escaped, and the
 * icon is inline SVG (DESIGN.md: no emojis as icons).
 */
export function renderErrorHtml(message: string, options: RenderErrorOptions = {}): string {
  const { compact = false, title, hints = [], boxed = false } = options;
  const iconSize = compact ? 'w-4 h-4' : 'w-5 h-5';
  const text = compact ? 'text-xs' : 'text-sm';
  const box = boxed
    ? 'border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 rounded-lg'
    : '';
  const icon =
    `<svg class="${iconSize} shrink-0 mt-px" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">` +
    `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="${WARNING_ICON_PATH}"/></svg>`;
  const heading = title ? `<p class="font-semibold">${escapeHtml(title)}</p>` : '';
  const body = message ? `<p class="${title ? 'mt-1' : 'font-medium'}">${escapeHtml(message)}</p>` : '';
  const list = hints.length
    ? `<ul class="list-disc ml-5 mt-2">${hints.map((hint) => `<li>${escapeHtml(hint)}</li>`).join('')}</ul>`
    : '';
  return (
    `<div role="alert" class="flex items-start justify-center gap-2 ${compact ? 'p-3' : 'p-4'} ${text} ` +
    `text-amber-700 dark:text-amber-300 ${box}">${icon}<div class="min-w-0 text-left">${heading}${body}${list}</div></div>`
  );
}
