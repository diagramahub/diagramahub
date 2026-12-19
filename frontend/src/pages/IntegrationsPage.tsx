import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { Navigate } from 'react-router-dom';
import IntegrationsSection from '../components/admin/IntegrationsSection';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export default function IntegrationsPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('integrations.title'));
  const { user } = useAuth();

  // Only admins can access this page
  if (user?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 transition-colors">
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-6 md:pt-12 sm:pb-12">
        <div className="mb-6 sm:mb-8">
          <h1 className="page-title">
            {t('integrations.title')}
          </h1>
          <p className="mt-1 sm:mt-2 text-sm text-gray-600 dark:text-gray-400">
            {t('integrations.subtitle')}
          </p>
        </div>

        <IntegrationsSection />
      </main>
    </div>
  );
}
