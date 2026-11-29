import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, KeyRound, ShieldCheck } from 'lucide-react';
import AuthLayout from './AuthLayout';
import { useAuth } from '../../context/AuthContext';
import { useUI } from '../../context/UIContext';
import { errorMessage } from '../../services/api';
import Button from '../../components/common/Button';
import { Field, Input } from '../../components/common/Fields';

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, isAuthenticated, initializing } = useAuth();
  const { toast } = useUI();
  const [step, setStep] = useState('credentials');
  const [form, setForm] = useState({ email: '', password: '', mfaCode: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (initializing) return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Loading…</div>;
  if (isAuthenticated) return <Navigate to="/app" replace />;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await login(form);
      if (result.mfaRequired) {
        setStep('mfa');
        toast.info('MFA required', 'Enter the 6-digit code from your authenticator app.');
      } else {
        toast.success('Welcome back');
        navigate('/app', { replace: true });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title={step === 'mfa' ? 'Two-factor verification' : 'Sign in to Lockbyte'} subtitle={step === 'mfa' ? 'Confirm it is really you before continuing.' : 'Access your secure workspace.'}>
      <form onSubmit={submit} className="space-y-5">
        {error && <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs text-red-700">{error}</div>}
        {step === 'mfa' ? (
          <>
            <div className="flex items-center gap-2 rounded-lg border border-sky-500/20 bg-sky-500/5 px-3 py-2.5 text-xs text-sky-700">
              <ShieldCheck className="h-4 w-4" /> Multi-factor authentication is enabled for this account.
            </div>
            <Field label="Authenticator code" hint="Enter a 6-digit TOTP code or one of your recovery codes.">
              <Input
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                value={form.mfaCode}
                onChange={(event) => setForm({ ...form, mfaCode: event.target.value })}
                placeholder="000000"
                className="font-mono tracking-[.3em]"
              />
            </Field>
            <Button type="submit" variant="primary" loading={busy} className="w-full">
              Verify and continue <ArrowRight className="h-4 w-4" />
            </Button>
            <button type="button" onClick={() => { setStep('credentials'); setForm({ ...form, mfaCode: '' }); setError(''); }} className="w-full text-xs text-muted hover:text-slate-800">
              Use a different account
            </button>
          </>
        ) : (
          <>
            <Field label="Work email">
              <Input
                type="email"
                autoComplete="email"
                required
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                placeholder="you@company.com"
              />
            </Field>
            <Field label="Password">
              <Input
                type="password"
                autoComplete="current-password"
                required
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                placeholder="••••••••••"
              />
            </Field>
            <Button type="submit" variant="primary" loading={busy} className="w-full">
              Sign in <ArrowRight className="h-4 w-4" />
            </Button>
            <p className="text-center text-xs text-muted">
              New to Lockbyte? <Link to="/register" className="font-medium text-accent hover:underline">Create an organization</Link>
            </p>
          </>
        )}
        <div className="flex items-center justify-center gap-2 pt-2 text-[11px] text-slate-500">
          <KeyRound className="h-3.5 w-3.5" /> Sessions are protected with rotating refresh tokens
        </div>
      </form>
    </AuthLayout>
  );
}
