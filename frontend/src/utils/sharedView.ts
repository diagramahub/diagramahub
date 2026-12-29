/** Pure helpers for the shared diagram page (no DOM, testable in Node). */

const WORDS_PER_MINUTE = 200;

/** Minutes to read a Markdown description, rounded up; 0 when it is empty. */
export function readingMinutes(markdown: string | null | undefined): number {
  if (!markdown) return 0;
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|-]/g, ' ');
  const words = text.split(/\s+/).filter(Boolean).length;
  return words === 0 ? 0 : Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

/** File name for downloading shared code: the title made filesystem-safe, plus the type's extension. */
export function codeDownloadName(title: string | null | undefined, extension: string): string {
  const safe = (title || '').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_').trim().slice(0, 120);
  return `${safe || 'diagram'}${extension}`;
}

export const CODE_FONT_SIZES = [11, 12, 13, 14, 16, 18] as const;
export const DEFAULT_CODE_FONT_SIZE = 13;

/** Next font size in the viewer's scale; stays at either end. */
export function stepFontSize(current: number, direction: 1 | -1): number {
  const sizes: readonly number[] = CODE_FONT_SIZES;
  const index = sizes.indexOf(current);
  const from = index === -1 ? sizes.indexOf(DEFAULT_CODE_FONT_SIZE) : index;
  return sizes[Math.min(sizes.length - 1, Math.max(0, from + direction))];
}

export const PANEL_MIN_WIDTH = 320;
export const PANEL_DEFAULT_WIDTH = 440;
export const PANEL_MAX_WIDTH = 760;

/** Side panel width kept between the minimum and the smaller of the maximum and 60% of the window. */
export function clampPanelWidth(width: number, windowWidth: number): number {
  const max = Math.max(PANEL_MIN_WIDTH, Math.min(PANEL_MAX_WIDTH, Math.round(windowWidth * 0.6)));
  return Math.round(Math.min(max, Math.max(PANEL_MIN_WIDTH, width)));
}
