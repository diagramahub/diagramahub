import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { colorizeDiagramCode } from '../../utils/colorizeCode';
import { codeFileExtension } from '../../utils/diagramTypes';
import { downloadBlob } from '../../utils/download';
import { CODE_FONT_SIZES, DEFAULT_CODE_FONT_SIZE, codeDownloadName, stepFontSize } from '../../utils/sharedView';

interface SharedCodeViewerProps {
  code: string;
  diagramType: string;
  title: string;
}

interface CodePrefs {
  wrap: boolean;
  fontSize: number;
}

const PREFS_KEY = 'dh.sharedView.code';

function loadPrefs(): CodePrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') as Partial<CodePrefs>;
    const sizes: readonly number[] = CODE_FONT_SIZES;
    return {
      wrap: saved.wrap === true,
      fontSize: typeof saved.fontSize === 'number' && sizes.includes(saved.fontSize) ? saved.fontSize : DEFAULT_CODE_FONT_SIZE,
    };
  } catch {
    return { wrap: false, fontSize: DEFAULT_CODE_FONT_SIZE };
  }
}

const iconButton =
  'inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 hover:bg-gray-200/70 hover:text-gray-900 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50 disabled:opacity-40 disabled:pointer-events-none dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100';

/**
 * Read-only code of a shared diagram: line numbers, the editor's colors (plain
 * text until they load), wrap and text size kept between visits, copy and download.
 * A static view instead of the editor: nothing to edit, no cursor, light to load.
 */
export function SharedCodeViewer({ code, diagramType, title }: SharedCodeViewerProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [prefs, setPrefs] = useState<CodePrefs>(loadPrefs);
  const [copied, setCopied] = useState(false);
  const [colored, setColored] = useState<{ key: string; lines: string[] } | null>(null);
  const lines = code.split('\n');
  const extension = codeFileExtension(diagramType);
  const colorKey = `${diagramType}:${theme}:${code}`;
  const coloredLines = colored?.key === colorKey ? colored.lines : null;
  const gutter = `${String(lines.length).length + 2}ch`;

  useEffect(() => {
    if (colored?.key === colorKey) return;
    let alive = true;
    colorizeDiagramCode(code, diagramType, theme === 'dark')
      .then((result) => { if (alive) setColored({ key: colorKey, lines: result }); })
      .catch(() => { /* stay plain */ });
    return () => { alive = false; };
  }, [code, diagramType, theme, colorKey, colored?.key]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const updatePrefs = (next: Partial<CodePrefs>) => {
    setPrefs((current) => {
      const merged = { ...current, ...next };
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(merged)); } catch { /* private mode */ }
      return merged;
    });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch { /* clipboard blocked */ }
  };

  const download = () => {
    downloadBlob(new Blob([code], { type: 'text/plain;charset=utf-8' }), codeDownloadName(title, extension));
  };

  const minSize = prefs.fontSize === CODE_FONT_SIZES[0];
  const maxSize = prefs.fontSize === CODE_FONT_SIZES[CODE_FONT_SIZES.length - 1];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-gray-200 bg-gray-50 px-3 dark:border-gray-800 dark:bg-gray-950/60">
        <span className="truncate font-mono text-xs text-gray-600 dark:text-gray-300">diagram{extension}</span>
        <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500">{t('sharedView.lines', { count: lines.length })}</span>
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => updatePrefs({ wrap: !prefs.wrap })}
            aria-pressed={prefs.wrap}
            className={`${iconButton} ${prefs.wrap ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300' : ''}`}
            aria-label={t('sharedView.wrapLines')}
            title={t('sharedView.wrapLines')}
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h13a3 3 0 010 6h-4m0 0l2-2m-2 2l2 2M4 18h5" />
            </svg>
          </button>
          <button type="button" onClick={() => updatePrefs({ fontSize: stepFontSize(prefs.fontSize, -1) })} disabled={minSize} className={`${iconButton} text-[11px] font-semibold`} aria-label={t('sharedView.smallerText')} title={t('sharedView.smallerText')}>
            A<span aria-hidden="true" className="text-[9px]">−</span>
          </button>
          <button type="button" onClick={() => updatePrefs({ fontSize: stepFontSize(prefs.fontSize, 1) })} disabled={maxSize} className={`${iconButton} text-sm font-semibold`} aria-label={t('sharedView.largerText')} title={t('sharedView.largerText')}>
            A<span aria-hidden="true" className="text-[10px]">+</span>
          </button>
          <span className="mx-1 h-4 w-px bg-gray-200 dark:bg-gray-700" aria-hidden="true" />
          <button
            type="button"
            onClick={copy}
            className={`${iconButton} ${copied ? 'text-green-600 dark:text-green-400' : ''}`}
            aria-label={copied ? t('sharedView.copied') : t('sharedView.copyCode')}
            title={copied ? t('sharedView.copied') : t('sharedView.copyCode')}
          >
            {copied ? (
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
            ) : (
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
            )}
          </button>
          <button type="button" onClick={download} className={iconButton} aria-label={t('sharedView.downloadCode', { file: `diagram${extension}` })} title={t('sharedView.downloadCode', { file: `diagram${extension}` })}>
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0 0l-4-4m4 4l4-4" /></svg>
          </button>
          <span className="sr-only" aria-live="polite">{copied ? t('sharedView.copied') : ''}</span>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-white dark:bg-gray-950" tabIndex={0} aria-label={t('sharedView.code')}>
        <pre className="py-3 font-mono text-gray-800 dark:text-gray-200" style={{ fontSize: prefs.fontSize, lineHeight: 1.6 }}>
          {lines.map((line, index) => (
            <div key={index} className={`flex items-start ${prefs.wrap ? '' : 'w-max min-w-full'}`}>
              <span
                className="sticky left-0 shrink-0 select-none bg-white pr-3 text-right text-gray-400 dark:bg-gray-950 dark:text-gray-600"
                style={{ width: gutter }}
                aria-hidden="true"
              >
                {index + 1}
              </span>
              {coloredLines ? (
                <code className={`pr-4 ${prefs.wrap ? 'min-w-0 whitespace-pre-wrap wrap-anywhere' : 'whitespace-pre'}`} dangerouslySetInnerHTML={{ __html: coloredLines[index] || ' ' }} />
              ) : (
                <code className={`pr-4 ${prefs.wrap ? 'min-w-0 whitespace-pre-wrap wrap-anywhere' : 'whitespace-pre'}`}>{line || ' '}</code>
              )}
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}
