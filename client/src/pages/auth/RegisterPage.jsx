import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import AuthLayout from './AuthLayout';
import { useAuth } from '../../context/AuthContext';
import { useUI } from '../../context/UIContext';
import { errorMessage } from '../../services/api';
import Button from '../../components/common/Button';
import { Field, Input } from '../../components/common/Fields';

export default function RegisterPage() {
  const navigate = useNavigate();
  const { register, isAuthenticated, initializing } = useAuth();
  const { toast } = useUI();
  const [form, setForm] = useState({ mode: 'personal', name: '', organizationName: '', email: '', password: '', confirmPassword: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (initializing) return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Loading…</div>;
  if (isAuthenticated) return <Navigate to="/app" replace />;

  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  async function submit(event) {
    event.preventDefault();
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = form.mode === 'personal'
        ? { ...form, organizationName: undefined }
        : form;
      await register(payload);
      toast.success(
        form.mode === 'personal' ? 'Personal workspace created' : 'Organization created',
        form.mode === 'personal' ? 'Your private drive is ready.' : 'You are the organization owner.'
      );
      navigate('/app', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Create your workspace" subtitle="A private drive for you, or a workspace for your team.">
      <form onSubmit={submit} className="space-y-4">
        {error && <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs text-red-700">{error}</div>}
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-panel2/40 p-1">
          {[['personal', 'Personal account'], ['organization', 'Organization']].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setForm({ ...form, mode: value })}
              className={`rounded-md px-3 py-2 text-xs font-medium transition ${form.mode === value ? 'bg-panel text-accent shadow-soft' : 'text-muted hover:text-slate-700'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name"><Input required autoComplete="name" value={form.name} onChange={set('name')} placeholder="Alex Morgan" /></Field>
          {form.mode === 'organization' && (
            <Field label="Organization"><Input required value={form.organizationName} onChange={set('organizationName')} placeholder="Acme Ltd" /></Field>
          )}
        </div>
        <Field label="Work email"><Input required type="email" autoComplete="email" value={form.email} onChange={set('email')} placeholder="you@company.com" /></Field>
        <Field label="Password" hint="Minimum 10 characters, including a letter and a number.">
          <Input required type="password" autoComplete="new-password" value={form.password} onChange={set('password')} placeholder="••••••••••" />
        </Field>
        <Field label="Confirm password">
          <Input required type="password" autoComplete="new-password" value={form.confirmPassword} onChange={set('confirmPassword')} placeholder="••••••••••" />
        </Field>
        <Button type="submit" variant="primary" loading={busy} className="w-full">
          Create workspace <ArrowRight className="h-4 w-4" />
        </Button>
        <p className="text-center text-xs text-muted">
          Already have an account? <Link to="/login" className="font-medium text-accent hover:underline">Sign in</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
