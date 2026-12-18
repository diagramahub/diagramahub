import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { useNavigate } from 'react-router-dom';

interface UpgradePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  resourceType: string;
  currentUsage: number;
  limit: number;
  /** False when published Community diagrams don't count: publishing one frees a slot. */
  publicCounts?: boolean;
}

export default function UpgradePlanModal({ isOpen, onClose, resourceType, currentUsage, limit, publicCounts }: UpgradePlanModalProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const titleId = useId();
  const panelRef = useDialogA11y(isOpen, onClose);

  if (!isOpen) return null;

  const publishFrees = resourceType === 'diagrams' && publicCounts === false;
  const resourceLabel = publishFrees ? t('subscription.usage.private_diagrams') : t(`subscription.usage.${resourceType}`, resourceType);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-white dark:bg-gray-900 rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/10 max-w-md w-full"
      >
        <div className="p-6">
          <div className="flex items-center justify-center w-14 h-14 rounded-full bg-amber-100 dark:bg-amber-900/30 mx-auto mb-4">
            <svg className="w-7 h-7 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h3 id={titleId} className="text-lg font-semibold text-center text-gray-900 dark:text-gray-100 mb-2">
            {t('subscription.upgradePlan.title')}
          </h3>
          <p className="text-sm text-center text-gray-500 dark:text-gray-400 mb-2">
            {t('subscription.upgradePlan.message', { resource: resourceLabel })}
          </p>
          <p className={`text-center text-sm font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 rounded-lg py-2 px-3 ${publishFrees ? 'mb-3' : 'mb-6'}`}>
            {resourceLabel}: {currentUsage}/{limit}
          </p>
          {publishFrees && (
            <p className="text-center text-xs text-gray-600 dark:text-gray-400 mb-6">{t('subscription.upgradePlan.publishHint')}</p>
          )}
          <div className="flex flex-col gap-3">
            <button
              onClick={() => {
                onClose();
                navigate('/profile?tab=subscription');
              }}
              className="btn btn-primary w-full"
            >
              {t('subscription.upgradePlan.action')}
            </button>
            <button
              onClick={onClose}
              className="btn btn-secondary w-full"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
