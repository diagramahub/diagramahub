import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDocumentTitle } from '../utils/documentTitle';

/**
 * Names the browser tab after the current page ("Mi diagrama · DiagramaHub"),
 * so several open tabs, the history and bookmarks can be told apart. Without
 * a title (still loading) the tab keeps the app's default title, which is
 * also restored when the page unmounts.
 *
 * `prefix` goes in front of the title, e.g. "• " while there are unsaved
 * changes.
 */
export function useDocumentTitle(title: string | null | undefined, prefix = '') {
  const { t, i18n } = useTranslation();
  const fallback = t('app.title');

  useEffect(() => {
    // main.tsx resets the title to app.title on every language change; listing
    // the language here puts the page title back right after.
    document.title = formatDocumentTitle(title, fallback, prefix);
  }, [title, fallback, prefix, i18n.language]);

  useEffect(() => () => {
    document.title = fallback;
  }, [fallback]);
}
