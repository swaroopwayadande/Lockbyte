import { useState } from 'react';
import { UsersRound, UserPlus, Search, ShieldCheck, Ban, CheckCircle2, ScrollText, Mail } from 'lucide-react';
import { RoleBadge, Badge } from '../components/common/Badge';
import { EmptyState, TableSkeleton, ErrorState } from '../components/common/Feedback';
import Pagination from '../components/common/Pagination';
import Modal from '../components/common/Modal';
import Button from '../components/common/Button';
import { Field, Input, Select, SearchInput } from '../components/common/Fields';
import { useResource } from '../hooks/useResource';
import { platformService } from '../services/platformService';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { errorMessage } from '../services/api';
import { formatDate, initials } from '../utils/format';

export default function TeamPage() {
  const { user: current } = useAuth();
  const { toast, confirm } = useUI();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteToken, setInviteToken] = useState('');
  const [inviteForm, setInviteForm] = useState({ email: '', role: 'MEMBER' });
  const [activity, setActivity] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'EMPLOYEE' });
  const [busy, setBusy] = useState(false);

  const members = useResource(() => platformService.users({ page, limit: 20, ...(search ? { search } : {}), ...(role ? { role } : {}) }), [page, search, role]);
  const invitations = useResource(() => (current?.role === 'ADMIN' ? platformService.invitations() : Promise.resolve({ invitations: [] })), [current?.role]);

  async function createMember() {
    setBusy(true);
    try {
      await platformService.createUser(form);
      toast.success('Team member created');
      setCreateOpen(false);
      setForm({ name: '', email: '', password: '', role: 'EMPLOYEE' });
      members.reload();
    } catch (error) {
      toast.error('Could not create user', errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function inviteMember() {
    setBusy(true);
    try {
      const result = await platformService.inviteMember(inviteForm);
      setInviteToken(result.token);
      toast.success('Invitation created', 'Copy the token and send it to the invitee.');
      invitations.reload();
    } catch (error) {
      toast.error('Could not create invitation', errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function revokeInvitation(invitation) {
    try {
      await platformService.revokeInvitation(invitation.id);
      toast.success('Invitation revoked');
      invitations.reload();
    } catch (error) {
      toast.error('Could not revoke invitation', errorMessage(error));
    }
  }

  async function updateMember(member, payload, message) {
    try {
      await platformService.updateUser(member._id, payload);
      toast.success(message);
      members.reload();
    } catch (error) {
      toast.error('Update failed', errorMessage(error));
    }
  }

  async function toggleStatus(member) {
    const suspending = member.status === 'active';
    const ok = await confirm({
      title: suspending ? 'Suspend this account?' : 'Reactivate this account?',
      message: suspending ? `${member.name} will be signed out of all sessions immediately.` : `${member.name} will be able to sign in again.`,
      confirmLabel: suspending ? 'Suspend' : 'Reactivate',
      destructive: suspending,
    });
    if (!ok) return;
    await updateMember(member, { status: suspending ? 'suspended' : 'active' }, suspending ? 'Account suspended' : 'Account reactivated');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Team Members</h1>
          <p className="mt-1 text-sm text-muted">Manage accounts, roles and access within your organization.</p>
        </div>
        {(current?.role === 'ADMIN' || current?.role === 'MANAGER') && (
          <div className="flex gap-2">
            {current?.role === 'ADMIN' && <Button onClick={() => { setInviteToken(''); setInviteOpen(true); }}><Mail className="h-4 w-4" /> Invite member</Button>}
            <Button variant="primary" onClick={() => setCreateOpen(true)}><UserPlus className="h-4 w-4" /> Add member</Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Search by name or email…" className="min-w-[220px] flex-1" />
        <Select value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className="sm:w-48">
          <option value="">All roles</option><option value="ADMIN">Admin</option><option value="MANAGER">Manager</option><option value="EMPLOYEE">Employee</option>
        </Select>
      </div>

      <div className="card overflow-hidden">
        {members.error ? <ErrorState message={members.error} onRetry={members.reload} /> : members.loading ? <TableSkeleton columns={6} /> : (members.data?.users?.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th className="th">Member</th><th className="th">Role</th><th className="th">Status</th><th className="th">MFA</th><th className="th">Last login</th><th className="th w-40" /></tr></thead>
            <tbody>
              {members.data.users.map((member) => (
                <tr key={member._id} className="tr-hover">
                  <td className="td"><div className="flex items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold">{initials(member.name)}</span><span className="min-w-0"><span className="block truncate text-sm text-slate-800">{member.name}{member._id === current?._id && <span className="ml-2 text-[10px] text-accent">you</span>}</span><span className="block truncate text-[11px] text-muted">{member.email}</span></span></div></td>
                  <td className="td">
                    {current?.role === 'ADMIN' && member._id !== current._id ? (
                      <Select value={member.role} onChange={(e) => updateMember(member, { role: e.target.value }, 'Role updated')} className="w-32 py-1.5 text-xs">
                        <option value="ADMIN">Admin</option><option value="MANAGER">Manager</option><option value="EMPLOYEE">Employee</option>
                      </Select>
                    ) : <RoleBadge role={member.role} />}
                  </td>
                  <td className="td"><Badge color={member.status === 'active' ? 'green' : 'red'} dot>{member.status}</Badge></td>
                  <td className="td">{member.mfaEnabled ? <Badge color="green"><ShieldCheck className="h-3 w-3" /> Enabled</Badge> : <Badge color="slate">Off</Badge>}</td>
                  <td className="td whitespace-nowrap text-xs text-muted">{formatDate(member.lastLoginAt)}</td>
                  <td className="td"><div className="flex justify-end gap-1">
                    <button onClick={() => setActivity(member)} className="rounded-md p-1.5 text-muted hover:bg-slate-100 hover:text-accent" title="View activity"><ScrollText className="h-4 w-4" /></button>
                    {current?.role === 'ADMIN' && member._id !== current._id && (
                      <button onClick={() => toggleStatus(member)} className="rounded-md p-1.5 text-muted hover:bg-slate-100" title={member.status === 'active' ? 'Suspend' : 'Reactivate'}>
                        {member.status === 'active' ? <Ban className="h-4 w-4 hover:text-red-700" /> : <CheckCircle2 className="h-4 w-4 hover:text-emerald-700" />}
                      </button>
                    )}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <EmptyState icon={UsersRound} title="No members found" message="Adjust your filters or invite a teammate." />)}
        <Pagination page={page} pages={members.data?.pages || 1} total={members.data?.total || 0} onChange={setPage} />
      </div>

      {current?.role === 'ADMIN' && (
        <div className="card overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">Pending invitations</h2>
            <p className="mt-0.5 text-xs text-muted">Tokens are shown once, stored only as a hash, expire automatically and can be revoked.</p>
          </div>
          {(invitations.data?.invitations || []).length === 0 ? (
            <p className="px-5 py-6 text-xs text-muted">No invitations yet.</p>
          ) : (
            <div className="table-wrap"><table className="table">
              <thead><tr><th className="th">Email</th><th className="th">Role</th><th className="th">Status</th><th className="th">Expires</th><th className="th w-24" /></tr></thead>
              <tbody>
                {invitations.data.invitations.map((invitation) => (
                  <tr key={invitation.id} className="tr-hover">
                    <td className="td text-xs text-slate-800">{invitation.email}</td>
                    <td className="td"><Badge color="slate">{invitation.role}</Badge></td>
                    <td className="td"><Badge color={invitation.status === 'PENDING' ? 'amber' : invitation.status === 'ACCEPTED' ? 'green' : 'slate'}>{invitation.status}</Badge></td>
                    <td className="td text-xs text-muted">{formatDate(invitation.expiresAt)}</td>
                    <td className="td">{invitation.status === 'PENDING' && <button onClick={() => revokeInvitation(invitation)} className="text-xs text-red-700 hover:underline">Revoke</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </div>
      )}

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite a member" size="sm" footer={<><Button onClick={() => setInviteOpen(false)}>Close</Button>{!inviteToken && <Button variant="primary" loading={busy} onClick={inviteMember}>Create invitation</Button>}</>}>
        {inviteToken ? (
          <div className="space-y-3">
            <p className="text-xs text-muted">Send this single-use token to the invitee. It will not be shown again.</p>
            <code className="block break-all rounded-lg border border-line bg-panel2/40 p-3 text-xs text-slate-800">{inviteToken}</code>
          </div>
        ) : (
          <div className="space-y-4">
            <Field label="Email"><Input type="email" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} placeholder="teammate@example.com" /></Field>
            <Field label="Role" hint="Viewer is read-only. Member can upload and manage their files.">
              <Select value={inviteForm.role} onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}>
                <option value="MEMBER">Member</option><option value="VIEWER">Viewer</option><option value="ADMIN">Admin</option>
              </Select>
            </Field>
          </div>
        )}
      </Modal>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add team member" size="sm" footer={<><Button onClick={() => setCreateOpen(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={createMember}>Create member</Button></>}>
        <div className="space-y-4">
          <Field label="Full name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Temporary password" hint="Minimum 10 characters with a letter and a number."><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <Field label="Role"><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="EMPLOYEE">Employee</option><option value="MANAGER">Manager</option>{current?.role === 'ADMIN' && <option value="ADMIN">Admin</option>}
          </Select></Field>
        </div>
      </Modal>

      <ActivityModal member={activity} onClose={() => setActivity(null)} />
    </div>
  );
}

function ActivityModal({ member, onClose }) {
  const { data, loading, error, reload } = useResource(
    () => (member ? platformService.userActivity(member._id, { limit: 30 }) : Promise.resolve({ logs: [] })),
    [member?._id]
  );
  return (
    <Modal open={Boolean(member)} onClose={onClose} title={`Activity · ${member?.name || ''}`} subtitle={member?.email} size="md" footer={<Button onClick={onClose}>Close</Button>}>
      {loading ? <TableSkeleton rows={4} columns={3} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <div className="space-y-2">
          {(data?.logs || []).length === 0 && <EmptyState icon={ScrollText} title="No activity recorded" />}
          {data?.logs.map((log) => (
            <div key={log._id} className="flex flex-wrap gap-2 rounded-lg border border-line bg-panel2/30 px-3 py-2 text-xs">
              <span className="font-medium text-slate-800">{log.action.replaceAll('_', ' ')}</span>
              <Badge color={log.result === 'success' ? 'green' : 'red'}>{log.result}</Badge>
              <span className="ml-auto text-muted">{formatDate(log.happenedAt)}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
