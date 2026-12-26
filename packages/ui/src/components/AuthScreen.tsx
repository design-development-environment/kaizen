import React, { useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { Squircle } from './Squircle';

export interface AuthScreenProps {
  mode: 'mock' | 'supabase';
  isDesktop: boolean;
  isOffline: boolean;
  isLoading: boolean;
  waitingForBrowser: boolean;
  error: string | null;
  onClearError: () => void;
  onCancelBrowserWait: () => void;
  onSignIn: (params: { email: string; password: string }) => Promise<void>;
  onSignUp: (params: { email: string; password: string; displayName: string }) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
}

const GoogleIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

export const AuthScreen: React.FC<AuthScreenProps> = ({
  mode,
  isDesktop,
  isOffline,
  isLoading,
  waitingForBrowser,
  error,
  onClearError,
  onCancelBrowserWait,
  onSignIn,
  onSignUp,
  onGoogleSignIn,
}) => {
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const visibleError = localError ?? error;

  const switchTab = (next: 'signin' | 'signup') => {
    setTab(next);
    setLocalError(null);
    onClearError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError();

    if (isOffline) {
      setLocalError("You're offline. Reconnect to sign in.");
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }
    if (tab === 'signup' && !displayName.trim()) {
      setLocalError('Please enter your name.');
      return;
    }

    if (tab === 'signin') {
      await onSignIn({ email: trimmedEmail, password });
    } else {
      await onSignUp({
        email: trimmedEmail,
        password,
        displayName: displayName.trim(),
      });
    }
  };

  return (
    <main className="kz-auth-page">
      <Squircle
        as="section"
        className="kz-auth-card"
        cornerRadius={20}
        borderColor="var(--color-border)"
        aria-label="Sign in to Kaizen"
      >
        <div className="kz-auth-header">
          <BrandMark size={36} />
          <h1 className="kz-auth-title">Kaizen</h1>
          <p className="kz-auth-subtitle">Simple, fast conversations with Hoshi.</p>
          {mode === 'mock' ? (
            <Squircle cornerRadius={8} className="kz-mock-pill" inline>
              Preview mode · local demo data
            </Squircle>
          ) : null}
        </div>

        <Squircle
          cornerRadius={12}
          className="kz-segmented"
          role="tablist"
          aria-label="Authentication mode"
        >
          <Squircle
            as="button"
            type="button"
            role="tab"
            cornerRadius={9}
            aria-selected={tab === 'signin'}
            className="kz-segmented-btn"
            onClick={() => switchTab('signin')}
          >
            Log in
          </Squircle>
          <Squircle
            as="button"
            type="button"
            role="tab"
            cornerRadius={9}
            aria-selected={tab === 'signup'}
            className="kz-segmented-btn"
            onClick={() => switchTab('signup')}
          >
            Sign up
          </Squircle>
        </Squircle>

        {waitingForBrowser ? (
          <Squircle
            cornerRadius={12}
            className="kz-banner kz-banner-info"
            style={{ marginBottom: 16, flexDirection: 'column', gap: 10 }}
            role="status"
            aria-live="polite"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Loader2 size={16} style={{ animation: 'kz-spin 0.9s linear infinite', flexShrink: 0 }} />
              <span>
                {isDesktop
                  ? 'Finish signing in with Google in your browser, then return to Kaizen.'
                  : 'Redirecting to Google sign-in…'}
              </span>
            </div>
            <Squircle
              as="button"
              type="button"
              inline
              cornerRadius={8}
              className="kz-btn kz-btn-secondary"
              style={{ alignSelf: 'flex-start', minHeight: 30, fontSize: 12 }}
              onClick={onCancelBrowserWait}
            >
              Cancel
            </Squircle>
          </Squircle>
        ) : null}

        {visibleError ? (
          <Squircle
            key={visibleError}
            cornerRadius={12}
            className="kz-banner kz-banner-error kz-error-shake"
            style={{ marginBottom: 16 }}
            role="alert"
          >
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>{visibleError}</span>
          </Squircle>
        ) : null}

        <Squircle
          as="button"
          type="button"
          cornerRadius={10}
          borderColor="var(--color-border-strong)"
          className="kz-btn kz-btn-secondary"
          style={{ width: '100%' }}
          onClick={() => {
            setLocalError(null);
            onClearError();
            void onGoogleSignIn();
          }}
          disabled={isLoading || isOffline}
        >
          <GoogleIcon />
          <span>Continue with Google</span>
        </Squircle>

        <div className="kz-divider" aria-hidden="true">
          or
        </div>

        <form className="kz-form" onSubmit={handleSubmit} noValidate>
          {tab === 'signup' ? (
            <div className="kz-field">
              <label className="kz-label" htmlFor="auth-name">
                Name
              </label>
              <Squircle
                cornerRadius={10}
                borderColor="var(--color-border-strong)"
                className="kz-input-shell"
              >
                <input
                  id="auth-name"
                  className="kz-input"
                  type="text"
                  autoComplete="name"
                  placeholder="Your name"
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={isLoading}
                />
              </Squircle>
            </div>
          ) : null}

          <div className="kz-field">
            <label className="kz-label" htmlFor="auth-email">
              Email
            </label>
            <Squircle
              cornerRadius={10}
              borderColor="var(--color-border-strong)"
              className="kz-input-shell"
            >
              <input
                id="auth-email"
                className="kz-input"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isLoading}
              />
            </Squircle>
          </div>

          <div className="kz-field">
            <label className="kz-label" htmlFor="auth-password">
              Password
            </label>
            <Squircle
              cornerRadius={10}
              borderColor="var(--color-border-strong)"
              className="kz-input-shell"
            >
              <input
                id="auth-password"
                className="kz-input"
                type="password"
                autoComplete={tab === 'signin' ? 'current-password' : 'new-password'}
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
              />
            </Squircle>
          </div>

          <Squircle
            as="button"
            type="submit"
            cornerRadius={10}
            className="kz-btn kz-btn-primary"
            style={{ width: '100%', marginTop: 4 }}
            disabled={isLoading || isOffline}
          >
            {isLoading
              ? tab === 'signin'
                ? 'Signing in…'
                : 'Creating account…'
              : tab === 'signin'
                ? 'Log in'
                : 'Create account'}
          </Squircle>
        </form>

        <p className="kz-auth-footnote">
          {tab === 'signup'
            ? 'Private test build — email confirmation is disabled.'
            : 'Powered by Hoshi, Kaizen’s assistant.'}
        </p>
      </Squircle>
    </main>
  );
};
