import React, { useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import OAuthButtons from '../components/OAuthButtons';
import LanguageSelector from '../components/LanguageSelector';
import AnimatedBackground from '../components/AnimatedBackground';
import { INACTIVE_USER_DETAIL } from '../services/api';
import ThemeToggleButton from '../components/ThemeToggleButton';
import { BrandLogo } from '../components/BrandLogo';
import { rememberReturnTo, takeReturnTo } from '../utils/returnTo';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  useDocumentTitle(t('auth.login'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const oauthError = searchParams.get('oauth_error');
  // Sent here because an admin blocked the account (open session or OAuth sign-in).
  const accountBlocked = searchParams.get('account_blocked') === '1' || oauthError === 'blocked';
  // Came from a public page (e.g. the community): go back there after signing in.
  const next = searchParams.get('next');
  React.useEffect(() => {
    rememberReturnTo(next);
  }, [next]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const result = await login(email, password);

      if (result && result.mfa_required) {
        navigate('/mfa-verify', {
          state: {
            mfa_token: result.mfa_token,
            mfa_default_method: result.mfa_default_method,
            available_methods: result.available_methods,
            email: email,
          },
        });
      } else {
        navigate(takeReturnTo('/dashboard'));
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      setError(message === INACTIVE_USER_DETAIL ? t('auth.accountBlocked') : message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 relative">
      <AnimatedBackground />
      <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
        <ThemeToggleButton />
        <LanguageSelector />
      </div>
      <div className="max-w-md w-full space-y-8 bg-white dark:bg-gray-900 p-8 rounded-xl border border-gray-200 dark:border-gray-800 shadow-xs">
        <div>
          <h2 className="mt-6 flex justify-center">
            <BrandLogo size="lg" />
          </h2>
          <p className="mt-2 text-center text-sm text-gray-600 dark:text-gray-400">
            {t('auth.loginSubtitle')}
          </p>
        </div>
        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {error && (
            <div className="bg-red-50 dark:bg-red-900/30 border border-red-400 dark:border-red-700 text-red-700 dark:text-red-400 px-4 py-3 rounded-sm relative">
              <span className="block sm:inline">{error}</span>
            </div>
          )}
          {(oauthError || accountBlocked) && !error && (
            <div className="bg-red-50 dark:bg-red-900/30 border border-red-400 dark:border-red-700 text-red-700 dark:text-red-400 px-4 py-3 rounded-sm relative">
              <span className="block sm:inline">{accountBlocked ? t('auth.accountBlocked') : t('oauth.callbackError')}</span>
            </div>
          )}
          <div className="rounded-md shadow-xs space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {t('common.email')}
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input relative focus:z-10"
                placeholder={t('common.email')}
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {t('common.password')}
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input relative pr-10 focus:z-10"
                  placeholder={t('common.password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                  aria-label={showPassword ? t('password.hide') : t('password.show')}
                >
                  {showPassword ? (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary group relative w-full flex justify-center"
            >
              {loading ? t('auth.loggingIn') : t('auth.loginButton')}
            </button>
          </div>

          <OAuthButtons mode="login" />

          <div className="text-center space-y-2">
            <Link to="/forgot-password" className="block font-medium text-purple-600 hover:text-purple-500 dark:text-purple-400 dark:hover:text-purple-300 text-sm">
              {t('auth.forgotPassword')}
            </Link>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {t('auth.noAccount')}{' '}
              <Link to="/register" className="font-medium text-purple-600 hover:text-purple-500 dark:text-purple-400 dark:hover:text-purple-300">
                {t('auth.register')}
              </Link>
            </p>
            <p className="text-xs text-gray-400 dark:text-gray-500 pt-2">v{__APP_VERSION__}</p>
          </div>
        </form>
      </div>
    </div>
  );
};

export default LoginPage;
