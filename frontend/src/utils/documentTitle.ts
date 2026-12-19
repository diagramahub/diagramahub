export const APP_NAME = 'DiagramaHub';

/** Longest page title kept in the tab; longer names are cut with "…". */
export const MAX_PAGE_TITLE = 60;

/**
 * Browser tab title for a page: "<page> · DiagramaHub". Without a page title
 * it falls back to the app's default title.
 */
export function formatDocumentTitle(title: string | null | undefined, fallback: string, prefix = ''): string {
  const clean = (title ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  const short = clean.length > MAX_PAGE_TITLE ? `${clean.slice(0, MAX_PAGE_TITLE - 1).trimEnd()}…` : clean;
  return `${prefix}${short} · ${APP_NAME}`;
}
