import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import AuthLayout from './auth/AuthLayout';
import { authService } from '../services/authService';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { errorMessage } from '../services/api';
import Button from '../components/common/Button';
import { Field, Input } from '../components/common/Fields';

export default function InvitePage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, initializing, applySession } = useAuth();
  const { toast } = useUI();
  const [form, setForm] = useState({ name: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (initializing) return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Loading…</div>;
  if (isAuthenticated) return <Navigate to="/app" replace />;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await authService.acceptInvitation(token, form);
      applySession?.(data);
      toast.success('Invitation accepted', 'You have joined the workspace.');
      window.location.href = '/app';
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Join a workspace" subtitle="Your invitation is bound to a specific email address.">
      <form onSubmit={submit} className="space-y-4">
        {error && <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs text-red-700">{error}</div>}
        <div className="rounded-lg border border-line bg-panel2/40 px-3 py-2 text-xs text-muted">
          New here? Your personal account will be created first, then you will join the workspace.
        </div>
        <Field label="Your name" hint="Only needed when creating a new account.">
          <Input autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Alex Morgan" />
        </Field>
        <Field label="Password" hint="Your new password, or the password of your existing account.">
          <Input required type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••••" />
        </Field>
        <Button type="submit" variant="primary" loading={busy} className="w-full">
          Accept invitation <ArrowRight className="h-4 w-4" />
        </Button>
        <p className="text-center text-xs text-muted">
          No invitation? <Link to="/register" className="font-medium text-accent hover:underline">Create an account</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
