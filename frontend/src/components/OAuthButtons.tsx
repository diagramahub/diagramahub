import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import apiService from '../services/api';
import { ActiveOAuthProvider } from '../types/oauth';
import { OAUTH_AUTHORIZE_DOMAINS, safeExternalUrl } from '../utils/externalUrl';

interface OAuthButtonsProps {
  mode: 'login' | 'register';
}

const GoogleIcon: React.FC = () => (
  <svg className="w-5 h-5" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
      fill="#4285F4"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      fill="#FBBC05"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </svg>
);

const OAuthButtons: React.FC<OAuthButtonsProps> = ({ mode }) => {
  const { t } = useTranslation();
  const [providers, setProviders] = useState<ActiveOAuthProvider[]>([]);
  const [loadingProvider, setLoadingProvider] = useState<string | null>(null);

  useEffect(() => {
    const fetchProviders = async () => {
      try {
        const activeProviders = await apiService.getOAuthProviders();
        setProviders(activeProviders);
      } catch {
        // Graceful degradation: show nothing if fetch fails
        setProviders([]);
      }
    };
    fetchProviders();
  }, []);

  const handleOAuthClick = async (provider: string) => {
    setLoadingProvider(provider);
    try {
      const { authorization_url } = await apiService.getOAuthAuthorizeUrl(provider);
      // Only follow the provider's own sign-in page (no open redirect).
      const target = safeExternalUrl(authorization_url, OAUTH_AUTHORIZE_DOMAINS);
      if (!target) throw new Error('Unexpected OAuth authorization URL');
      window.location.href = target;
    } catch {
      setLoadingProvider(null);
    }
  };

  if (providers.length === 0) {
    return null;
  }

  const getProviderLabel = (provider: string): string => {
    const providerName = t(`oauth.${provider}`, provider.charAt(0).toUpperCase() + provider.slice(1));
    if (mode === 'login') {
      return t('oauth.signInWith', { provider: providerName });
    }
    return t('oauth.signUpWith', { provider: providerName });
  };

  const getProviderIcon = (provider: string) => {
    switch (provider) {
      case 'google':
        return <GoogleIcon />;
      default:
        return null;
    }
  };

  return (
    <div className="mt-6">
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-gray-300 dark:border-gray-700" />
        </div>
        <div className="relative flex justify-center text-sm">
          <span className="px-2 bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400">{t('oauth.divider')}</span>
        </div>
      </div>

      <div className="mt-6 space-y-3">
        {providers.map((p) => (
          <button
            key={p.provider}
            type="button"
            onClick={() => handleOAuthClick(p.provider)}
            disabled={loadingProvider !== null}
            className="w-full flex items-center justify-center gap-3 px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-md shadow-xs bg-white dark:bg-gray-800 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-purple-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {getProviderIcon(p.provider)}
            <span>
              {loadingProvider === p.provider
                ? t('common.loading')
                : getProviderLabel(p.provider)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};

export default OAuthButtons;
