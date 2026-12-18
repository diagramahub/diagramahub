import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { snippet } from '../../utils/apiKeys';
import type { CreatedApiToken } from '../../types/apiTokens';

interface NewKeyRevealProps {
  created: CreatedApiToken;
  baseUrl: string;
}

/** A key that was just created or rotated: shown once, with copy and a first call to try it. */
export function NewKeyReveal({ created, baseUrl }: NewKeyRevealProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(created.token);
      setCopied(true);
    } catch {
      /* the key stays selectable in the field */
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 px-4 py-3 rounded-lg text-sm" role="status">
        {t('apiKeys.copyNow')}
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          readOnly
          value={created.token}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={t('apiKeys.keyLabel')}
          className="input font-mono text-xs bg-gray-50 dark:bg-gray-950"
        />
        <button type="button" onClick={copy} className="btn btn-secondary shrink-0">
          {copied ? t('apiKeys.copied') : t('apiKeys.copy')}
        </button>
      </div>
      <div>
        <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{t('apiKeys.tryIt')}</p>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{t('apiKeys.tryItHint')}</p>
        <pre className="mt-2 text-xs leading-5 font-mono bg-gray-50 dark:bg-gray-950 text-gray-800 dark:text-gray-200 rounded-lg border border-gray-200 dark:border-gray-800 p-3 overflow-x-auto">
          {`export DIAGRAMAHUB_API_KEY="${created.token}"\n${snippet({ method: 'GET', path: created.permissions.projects !== 'none' ? '/projects' : '/diagrams/recent' }, baseUrl, 'curl')}`}
        </pre>
      </div>
    </div>
  );
}
