import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkdownPreview } from '../MarkdownPreview';
import { readingMinutes } from '../../utils/sharedView';

interface SharedDescriptionProps {
  markdown: string;
}

interface Heading {
  text: string;
  level: number;
}

/** A table of contents appears from this many headings on. */
const TOC_MIN_HEADINGS = 3;

const iconButton =
  'inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 hover:bg-gray-200/70 hover:text-gray-900 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100';

/** A shared diagram's description: reading time, a contents list for long ones, copy, and a comfortable line length. */
export function SharedDescription({ markdown }: SharedDescriptionProps) {
  const { t } = useTranslation();
  const articleRef = useRef<HTMLDivElement>(null);
  const headingElements = useRef<HTMLElement[]>([]);
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [copied, setCopied] = useState(false);
  const minutes = readingMinutes(markdown);

  // Read the headings from the rendered Markdown, so the list matches what is shown.
  useLayoutEffect(() => {
    const elements = Array.from(articleRef.current?.querySelectorAll<HTMLElement>('h1, h2, h3') ?? []);
    headingElements.current = elements;
    setHeadings(elements.map((el) => ({ text: el.textContent?.trim() || '', level: Number(el.tagName[1]) })));
  }, [markdown]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
    } catch { /* clipboard blocked */ }
  };

  const goTo = (index: number) => {
    const target = headingElements.current[index];
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  };

  const topLevel = Math.min(...headings.map((h) => h.level));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-gray-200 bg-gray-50 px-3 dark:border-gray-800 dark:bg-gray-950/60">
        {minutes > 0 && (
          <span className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            {t('sharedView.readingTime', { count: minutes })}
          </span>
        )}
        <button
          type="button"
          onClick={copy}
          className={`${iconButton} ml-auto ${copied ? 'text-green-600 dark:text-green-400' : ''}`}
          aria-label={copied ? t('sharedView.copied') : t('sharedView.copyDescription')}
          title={copied ? t('sharedView.copied') : t('sharedView.copyDescription')}
        >
          {copied ? (
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
          ) : (
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
          )}
        </button>
        <span className="sr-only" aria-live="polite">{copied ? t('sharedView.copied') : ''}</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-smooth">
        <div className="mx-auto max-w-[68ch] px-5 py-5 sm:px-6">
          {headings.length >= TOC_MIN_HEADINGS && (
            <nav aria-label={t('sharedView.onThisPage')} className="mb-5 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 dark:border-gray-800 dark:bg-gray-950/50">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t('sharedView.onThisPage')}</p>
              <ol className="space-y-0.5 text-sm">
                {headings.map((heading, index) => (
                  <li key={index} style={{ paddingLeft: `${(heading.level - topLevel) * 0.875}rem` }}>
                    <button
                      type="button"
                      onClick={() => goTo(index)}
                      className="w-full truncate rounded-sm py-0.5 text-left text-gray-600 hover:text-purple-700 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50 dark:text-gray-300 dark:hover:text-purple-300"
                    >
                      {heading.text}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <div ref={articleRef} className="[&_h1]:scroll-mt-4 [&_h2]:scroll-mt-4 [&_h3]:scroll-mt-4 [&_:focus]:outline-hidden">
            <MarkdownPreview style={{ fontSize: '0.9375rem' }}>{markdown}</MarkdownPreview>
          </div>
        </div>
      </div>
    </div>
  );
}
