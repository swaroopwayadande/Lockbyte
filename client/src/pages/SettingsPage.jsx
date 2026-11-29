import { useState } from 'react';
import { UserRound, KeyRound, ShieldCheck, Building2, LockKeyhole, CheckCircle2, Copy } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { authService } from '../services/authService';
import { platformService } from '../services/platformService';
import { errorMessage } from '../services/api';
import Button from '../components/common/Button';
import Modal from '../components/common/Modal';
import { Field, Input } from '../components/common/Fields';
import { Badge, RoleBadge } from '../components/common/Badge';
import { formatDate, initials } from '../utils/format';

function Panel({ icon: Icon, title, subtitle, children }) {
  return (
    <section className="card p-5">
      <div className="mb-5 flex items-start gap-3 border-b border-line pb-4">
        <div className="rounded-lg border border-line bg-panel2 p-2 text-accent"><Icon className="h-4 w-4" /></div>
        <div><h2 className="text-sm font-semibold text-slate-100">{title}</h2>{subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}</div>
      </div>
      {children}
    </section>
  );
}

export default function SettingsPage() {
  const { user, organization, security, isAdmin, refreshMe } = useAuth();
  const { toast, confirm } = useUI();
  const [passwords, setPasswords] = useState({ current: '', next: '' });
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(null);
  const [disablePassword, setDisablePassword] = useState('');
  const [orgForm, setOrgForm] = useState({ name: organization?.name || '', allowEmployeeSharing: organization?.settings?.allowEmployeeSharing, allowExternalLinks: organization?.settings?.allowExternalLinks });
  const [busy, setBusy] = useState(false);

  async function run(action, message) {
    setBusy(true);
    try {
      await action();
      toast.success(message);
    } catch (error) {
      toast.error('Action failed', errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function startMfa() {
    await run(async () => {
      const data = await authService.setupMfa();
      setSetup(data);
    }, 'Scan the QR code to continue');
  }

  async function verifyMfa() {
    await run(async () => {
      const data = await authService.verifyMfa(code);
      setSetup(null);
      setCode('');
      setRecovery(data.recoveryCodes);
      await refreshMe();
    }, 'Multi-factor authentication enabled');
  }

  async function copyCodes() {
    try {
      await navigator.clipboard.writeText((recovery?.recoveryCodes || []).join('\n'));
      toast.success('Recovery codes copied');
    } catch {
      toast.info('Write down your recovery codes', (recovery?.recoveryCodes || []).join(' '));
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">Settings</h1>
        <p className="mt-1 text-sm text-muted">Manage your profile, security preferences and organization policy.</p>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel icon={UserRound} title="Your profile" subtitle="Identity within your organization">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-700 text-lg font-semibold text-slate-100">{initials(user?.name)}</div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-100">{user?.name}</p>
              <p className="truncate text-xs text-muted">{user?.email}</p>
              <div className="mt-1 flex items-center gap-2"><RoleBadge role={user?.role} /><Badge color={user?.status === 'active' ? 'green' : 'red'}>{user?.status}</Badge></div>
            </div>
          </div>
          <dl className="mt-5 space-y-2 border-t border-line pt-4 text-xs">
            <div className="flex justify-between gap-4"><dt className="text-muted">Organization</dt><dd className="truncate text-slate-200">{organization?.name || '—'}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted">Member since</dt><dd className="text-slate-200">{formatDate(user?.createdAt, false)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted">Last login</dt><dd className="text-slate-200">{formatDate(user?.lastLoginAt)}</dd></div>
          </dl>
        </Panel>

        <Panel icon={ShieldCheck} title="Multi-factor authentication" subtitle="TOTP codes with single-use recovery codes">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-slate-200">{user?.mfaEnabled ? 'MFA is enabled' : 'MFA is not enabled'}</p>
              <p className="mt-1 text-xs text-muted">{user?.mfaEnabled ? 'A code is required on every sign-in.' : 'Protect your account with an authenticator app.'}</p>
            </div>
            <Badge color={user?.mfaEnabled ? 'green' : 'amber'} dot>{user?.mfaEnabled ? 'Protected' : 'Not protected'}</Badge>
          </div>
          <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
            {!user?.mfaEnabled ? <Button variant="primary" onClick={startMfa} loading={busy}>Set up MFA</Button> : (
              <>
                <Button loading={busy} onClick={() => run(async () => { setRecovery(await authService.recoveryCodes()); }, 'Recovery codes regenerated')}>Regenerate recovery codes</Button>
                <Button variant="danger" loading={busy} onClick={async () => {
                  const ok = await confirm({ title: 'Disable MFA?', message: 'Your account will be less secure. You must enter your password to confirm.', destructive: true, confirmLabel: 'Disable MFA' });
                  if (!ok) return;
                  await run(async () => { await authService.disableMfa(disablePassword); setDisablePassword(''); await refreshMe(); }, 'MFA disabled');
                }}>Disable MFA</Button>
                <Input type="password" placeholder="Password to disable" value={disablePassword} onChange={(e) => setDisablePassword(e.target.value)} className="max-w-[220px]" />
              </>
            )}
          </div>
        </Panel>

        <Panel icon={KeyRound} title="Change password" subtitle="Changing your password revokes all active sessions">
          <div className="grid max-w-md gap-4">
            <Field label="Current password"><Input type="password" autoComplete="current-password" value={passwords.current} onChange={(e) => setPasswords({ ...passwords, current: e.target.value })} /></Field>
            <Field label="New password" hint="At least 10 characters with a letter and a number."><Input type="password" autoComplete="new-password" value={passwords.next} onChange={(e) => setPasswords({ ...passwords, next: e.target.value })} /></Field>
            <div><Button variant="primary" loading={busy} disabled={!passwords.current || !passwords.next} onClick={() => run(async () => {
              await authService.changePassword({ currentPassword: passwords.current, newPassword: passwords.next });
              setPasswords({ current: '', next: '' });
            }, 'Password changed. Please sign in again on other devices.')}>Update password</Button></div>
          </div>
        </Panel>

        <Panel icon={Building2} title="Organization policy" subtitle={isAdmin ? 'Administrators can update these settings' : 'Read-only for your role'}>
          <div className="grid gap-4">
            <Field label="Organization name"><Input disabled={!isAdmin} value={orgForm.name} onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })} /></Field>
            <label className="flex items-center gap-3 rounded-lg border border-line bg-panel2/40 p-3">
              <input type="checkbox" disabled={!isAdmin} checked={Boolean(orgForm.allowEmployeeSharing)} onChange={(e) => setOrgForm({ ...orgForm, allowEmployeeSharing: e.target.checked })} className="h-4 w-4 accent-sky-400" />
              <span><span className="block text-xs text-slate-200">Employees may share files</span><span className="block text-[11px] text-muted">Direct sharing with teammates</span></span>
            </label>
            <label className="flex items-center gap-3 rounded-lg border border-line bg-panel2/40 p-3">
              <input type="checkbox" disabled={!isAdmin} checked={Boolean(orgForm.allowExternalLinks)} onChange={(e) => setOrgForm({ ...orgForm, allowExternalLinks: e.target.checked })} className="h-4 w-4 accent-sky-400" />
              <span><span className="block text-xs text-slate-200">Allow expiring share links</span><span className="block text-[11px] text-muted">Token-based external access</span></span>
            </label>
            {isAdmin && <div><Button variant="primary" loading={busy} onClick={() => run(async () => {
              await platformService.updateOrganization(orgForm);
              await refreshMe();
            }, 'Organization settings saved')}>Save settings</Button></div>}
          </div>
        </Panel>
      </div>

      <Panel icon={LockKeyhole} title="Security status" subtitle="Runtime controls reported by the backend">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ['File encryption', 'AES-256-GCM', true],
            ['Malware scanning', security?.malwareScanningEnabled ? 'ClamAV enabled' : 'Disabled (dev mode)', Boolean(security?.malwareScanningEnabled)],
            ['Detection cache', security?.cacheFallback ? 'In-process fallback' : 'Redis', !security?.cacheFallback],
          ].map(([label, value, ok]) => (
            <div key={label} className="rounded-lg border border-line bg-panel2/40 p-3">
              <div className="flex items-center gap-2"><CheckCircle2 className={`h-4 w-4 ${ok ? 'text-emerald-400' : 'text-amber-400'}`} /><span className="text-xs text-slate-200">{label}</span></div>
              <p className="mt-2 text-[11px] text-muted">{value}</p>
            </div>
          ))}
        </div>
      </Panel>

      <Modal open={Boolean(setup)} onClose={() => setSetup(null)} title="Set up multi-factor authentication" subtitle="Scan this QR code with Google Authenticator, Authy or a compatible app." size="sm" footer={<><Button onClick={() => setSetup(null)}>Cancel</Button><Button variant="primary" loading={busy} disabled={code.length < 6} onClick={verifyMfa}>Verify & enable</Button></>}>
        <div className="space-y-4">
          {setup?.qrCodeDataUrl && <div className="flex justify-center rounded-lg border border-line bg-white p-4"><img src={setup.qrCodeDataUrl} alt="Authenticator QR code" className="h-44 w-44" /></div>}
          <div className="rounded-lg border border-line bg-base/50 p-3">
            <p className="text-[10px] uppercase tracking-wide text-muted">Manual entry key</p>
            <div className="mt-1 flex items-center gap-2"><code className="min-w-0 flex-1 break-all font-mono text-xs text-slate-200">{setup?.secret}</code><button onClick={() => navigator.clipboard?.writeText(setup?.secret || '')} className="text-muted hover:text-slate-100" aria-label="Copy secret"><Copy className="h-4 w-4" /></button></div>
          </div>
          <Field label="Verification code"><Input autoFocus inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="000000" className="text-center font-mono tracking-[.3em]" /></Field>
        </div>
      </Modal>

      <Modal open={Boolean(recovery)} onClose={() => setRecovery(null)} title="Save your recovery codes" subtitle="Each code can be used once. Store them somewhere safe." size="sm" footer={<><Button onClick={copyCodes}><Copy className="h-4 w-4" /> Copy</Button><Button variant="primary" onClick={() => setRecovery(null)}>I've saved them</Button></>}>
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
          {recovery?.recoveryCodes.map((item) => <code key={item} className="font-mono text-sm text-amber-200">{item}</code>)}
        </div>
      </Modal>
    </div>
  );
}
