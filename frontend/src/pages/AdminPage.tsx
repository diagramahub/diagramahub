import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { Navigate } from 'react-router-dom';
import UserMfaManagement from '../components/admin/UserMfaManagement';
import PlanList from '../components/admin/PlanList';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export default function AdminPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('sidebar.administration'));
  const { user } = useAuth();

  // Only admins can access this page
  if (user?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 transition-colors">
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-12">
        <div className="mb-6 sm:mb-8">
          <h1 className="page-title">
            {t('sidebar.userManagement')}
          </h1>
          <p className="mt-1 sm:mt-2 text-sm text-gray-600 dark:text-gray-400">
            {t('admin.users.description')}
          </p>
        </div>

        <div className="space-y-8">
          <UserMfaManagement />
          <PlanList />
        </div>
      </main>
    </div>
  );
}
