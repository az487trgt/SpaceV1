import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  RefreshCw,
} from 'lucide-react';
import {
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmail,
  signUpWithEmail,
  updatePassword,
} from '../services/authService';

export type AuthScreenMode = 'signin' | 'signup' | 'forgot' | 'recovery';

interface AuthPanelProps {
  modeOverride?: AuthScreenMode | null;
  sessionExpired?: boolean;
  compact?: boolean;
  onSuccessMessage?: (msg: string) => void;
  onRecoveryComplete?: () => void;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({
  modeOverride = null,
  sessionExpired = false,
  compact = false,
  onSuccessMessage,
  onRecoveryComplete,
}) => {
  const [mode, setMode] = useState<AuthScreenMode>(modeOverride ?? 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [needsVerificationEmail, setNeedsVerificationEmail] = useState('');

  const activeMode = modeOverride ?? mode;

  const switchMode = (next: AuthScreenMode) => {
    setMode(next);
    setError('');
    setNotice('');
  };

  const handleResendVerification = async () => {
    const targetEmail = needsVerificationEmail || email.trim();
    if (!targetEmail) return;
    setBusy(true);
    setError('');
    try {
      await resendVerificationEmail(targetEmail);
      setNotice(`Verification link re-sent to ${targetEmail}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend verification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (activeMode === 'recovery') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setBusy(true);
      try {
        await updatePassword(password);
        setPassword('');
        setConfirmPassword('');
        const msg = 'Password updated. You are signed in.';
        setNotice(msg);
        onSuccessMessage?.(msg);
        onRecoveryComplete?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not update password.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (activeMode === 'forgot') {
      if (!email.trim()) {
        setError('Enter your account email.');
        return;
      }
      setBusy(true);
      try {
        await sendPasswordReset(email.trim());
        setNotice(`Password reset link sent to ${email.trim()}.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not send reset email.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }

    setBusy(true);
    try {
      if (activeMode === 'signin') {
        await signInWithEmail(email.trim(), password);
        setPassword('');
        onSuccessMessage?.('Signed in');
      } else {
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setBusy(false);
          return;
        }
        const res = await signUpWithEmail(
          email.trim(),
          password,
          displayName.trim() || 'Member'
        );
        setPassword('');
        if (res.needsVerification) {
          setNeedsVerificationEmail(email.trim());
          setNotice(
            `Verification email sent to ${email.trim()}. Confirm your inbox before signing in.`
          );
        } else {
          onSuccessMessage?.('Account created');
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Authentication failed.';
      if (/email not confirmed/i.test(message)) {
        setNeedsVerificationEmail(email.trim());
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`auth-card ${compact ? 'auth-card--compact' : ''}`}>
      {sessionExpired && (
        <div className="auth-banner warn" role="alert">
          <AlertCircle size={15} strokeWidth={1.85} />
          <span>Your session expired. Sign in again to continue.</span>
        </div>
      )}

      {activeMode !== 'recovery' && (
        <>
          <div className="auth-card-head">
            <h2>
              {activeMode === 'signin'
                ? 'Sign in to SPACE'
                : activeMode === 'signup'
                ? 'Create your account'
                : 'Reset password'}
            </h2>
            <p className="muted tiny">
              {activeMode === 'forgot'
                ? 'We will send a recovery link to your email.'
                : 'Sign in with your email address.'}
            </p>
          </div>
        </>
      )}

      {activeMode === 'recovery' && (
        <div className="auth-card-head">
          <h2>Set a new password</h2>
          <p className="muted tiny">Enter a new password for your SPACE account.</p>
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit}>
        {activeMode === 'signup' && (
          <input
            className="modal-input"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Name (optional)"
            autoComplete="name"
          />
        )}

        {activeMode !== 'recovery' && (
          <div className="input-icon-wrap">
            <Mail size={15} strokeWidth={1.75} />
            <input
              className="modal-input with-icon"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              autoComplete="email"
              required
            />
          </div>
        )}

        {activeMode !== 'forgot' && (
          <div className="input-icon-wrap">
            <KeyRound size={15} strokeWidth={1.75} />
            <input
              className="modal-input with-icon"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={activeMode === 'recovery' ? 'New password' : 'Password'}
              autoComplete={
                activeMode === 'signin' ? 'current-password' : 'new-password'
              }
              required
            />
          </div>
        )}

        {activeMode === 'recovery' && (
          <div className="input-icon-wrap">
            <KeyRound size={15} strokeWidth={1.75} />
            <input
              className="modal-input with-icon"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              autoComplete="new-password"
              required
            />
          </div>
        )}

        {error && (
          <div className="auth-banner error" role="alert">
            <AlertCircle size={15} strokeWidth={1.85} />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="auth-banner success" role="status">
            <CheckCircle2 size={15} strokeWidth={1.85} />
            <span>{notice}</span>
          </div>
        )}

        {needsVerificationEmail && (
          <button
            type="button"
            className="secondary-btn small"
            onClick={handleResendVerification}
            disabled={busy}
          >
            <RefreshCw size={13} strokeWidth={1.85} />
            <span>Resend verification email</span>
          </button>
        )}

        <button
          type="submit"
          className="primary-btn full"
          disabled={busy}
        >
          {busy ? (
            <Loader2 size={15} strokeWidth={2} className="spin" />
          ) : (
            <LogIn size={15} strokeWidth={1.9} />
          )}
          <span>
            {busy
              ? 'Please wait…'
              : activeMode === 'signin'
              ? 'Sign in'
              : activeMode === 'signup'
              ? 'Create account'
              : activeMode === 'forgot'
              ? 'Send reset link'
              : 'Update password'}
          </span>
        </button>
      </form>

      {activeMode !== 'recovery' && (
        <div className="auth-footer-links">
          {activeMode === 'signin' && (
            <>
              <button type="button" onClick={() => switchMode('forgot')}>
                Forgot password?
              </button>
              <button type="button" onClick={() => switchMode('signup')}>
                Create account
              </button>
            </>
          )}
          {activeMode === 'signup' && (
            <button type="button" onClick={() => switchMode('signin')}>
              Already have an account? Sign in
            </button>
          )}
          {activeMode === 'forgot' && (
            <button type="button" onClick={() => switchMode('signin')}>
              Back to sign in
            </button>
          )}
        </div>
      )}
    </div>
  );
};
