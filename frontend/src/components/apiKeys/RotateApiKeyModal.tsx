import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import apiService from '../../services/api';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import { apiErrorMessage } from '../../utils/apiError';
import { keyLifetimeDays, withoutSecret } from '../../utils/apiKeys';
import type { ApiToken, CreatedApiToken } from '../../types/apiTokens';
import { NewKeyReveal } from './NewKeyReveal';

interface RotateApiKeyModalProps {
  /** The key to rotate; the dialog is closed while null. */
  apiKey: ApiToken | null;
  onClose: () => void;
  /** The key was rotated: the list should show its new hint and dates. */
  onRotated: (rotated: ApiToken) => void;
  baseUrl: string;
}

/**
 * Rotate an API key: revoke it and issue a new one with the same name, access
 * and lifetime. Confirms first (whatever uses the key breaks until it gets the
 * new one), then shows the new key once.
 */
export function RotateApiKeyModal({ apiKey, onClose, onRotated, baseUrl }: RotateApiKeyModalProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const [rotating, setRotating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rotated, setRotated] = useState<CreatedApiToken | null>(null);

  const close = () => {
    if (rotating) return;
    setError(null);
    setRotated(null);
    onClose();
  };
  const panelRef = useDialogA11y(apiKey !== null, close, !rotating);

  if (!apiKey) return null;

  const days = keyLifetimeDays(apiKey);

  const rotate = async () => {
    setRotating(true);
    setError(null);
    try {
      const result = await apiService.rotateApiToken(apiKey.id);
      setRotated(result);
      onRotated(withoutSecret(result));
    } catch (err: unknown) {
      setError(apiErrorMessage(err) || t('apiKeys.rotateError'));
    } finally {
      setRotating(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-2 sm:p-6">
      <div
        ref={panelRef}
        role={rotated ? 'dialog' : 'alertdialog'}
        aria-modal="true"
        aria-labelledby={titleId}
        className={`bg-white dark:bg-gray-900 rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/10 w-full max-h-[92vh] flex flex-col ${rotated ? 'max-w-2xl' : 'max-w-md'}`}
      >
        <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-800">
          <h3 id={titleId} className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            {rotated ? t('apiKeys.rotatedTitle') : t('apiKeys.rotateTitle')}
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5 truncate">
            {apiKey.name} <span className="font-mono text-xs">{rotated ? rotated.token_hint : apiKey.token_hint}</span>
          </p>
        </div>

        {rotated ? (
          <>
            <div className="px-5 py-4 overflow-y-auto">
              <NewKeyReveal created={rotated} baseUrl={baseUrl} />
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 rounded-b-xl flex justify-end">
              <button type="button" onClick={close} className="btn btn-primary">{t('apiKeys.done')}</button>
            </div>
          </>
        ) : (
          <>
            <div className="px-5 py-4 space-y-3 text-sm text-gray-600 dark:text-gray-300 overflow-y-auto">
              <p>{t('apiKeys.rotateMessage')}</p>
              <ul className="space-y-1.5">
                <li className="flex gap-2">
                  <CheckIcon />
                  {t('apiKeys.rotateKeeps')}
                </li>
                <li className="flex gap-2">
                  <CheckIcon />
                  {days === null ? t('apiKeys.rotateNeverExpires') : t('apiKeys.rotateExpires', { count: days })}
                </li>
              </ul>
              {error && <p className="text-red-600 dark:text-red-400" role="alert">{error}</p>}
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 rounded-b-xl flex gap-2 justify-end">
              <button type="button" onClick={close} disabled={rotating} className="btn btn-secondary">{t('common.cancel')}</button>
              <button type="button" onClick={rotate} disabled={rotating} className="btn btn-primary">
                {rotating ? t('apiKeys.rotating') : t('apiKeys.rotateConfirm')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg className="w-4 h-4 mt-0.5 shrink-0 text-purple-600 dark:text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
    </svg>
  );
}
