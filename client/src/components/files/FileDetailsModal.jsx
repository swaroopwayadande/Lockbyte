import { useEffect, useState } from 'react';
import { Info, Share2, Link2, Copy, Trash2, Pencil, Check } from 'lucide-react';
import Modal from '../common/Modal';
import Button from '../common/Button';
import { Field, Input, Select } from '../common/Fields';
import { Badge } from '../common/Badge';
import { useUI } from '../../context/UIContext';
import { useAuth } from '../../context/AuthContext';
import { fileService } from '../../services/fileService';
import { platformService } from '../../services/platformService';
import { errorMessage } from '../../services/api';
import { formatBytes, formatDate } from '../../utils/format';

const TABS = [
  { id: 'details', label: 'Details', icon: Info },
  { id: 'sharing', label: 'Sharing', icon: Share2 },
  { id: 'links', label: 'Links', icon: Link2 },
];

export default function FileDetailsModal({ file, open, onClose, onChanged, initialTab = 'details' }) {
  const { toast, confirm } = useUI();
  const { isManager } = useAuth();
  const [tab, setTab] = useState(initialTab);
  const [details, setDetails] = useState(null);
  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState('');
  const [access, setAccess] = useState('VIEWER');
  const [hours, setHours] = useState(168);
  const [maxDownloads, setMaxDownloads] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    if (!file) return;
    try {
      const [data, userData] = await Promise.all([
        fileService.get(file._id),
        isManager ? platformService.users({ limit: 100 }) : Promise.resolve({ users: [] }),
      ]);
      setDetails(data);
      setUsers(userData.users || []);
      setNewName(data.file.originalName);
    } catch (error) {
      toast.error('Could not load file details', errorMessage(error));
    }
  }

  useEffect(() => { if (open) load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open, file?._id]);

  async function run(action, message) {
    setBusy(true);
    try {
      await action();
      toast.success(message);
      await load();
      onChanged?.();
    } catch (error) {
      toast.error('Action failed', errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const f = details?.file || file;

  async function copyLink(token) {
    const url = `${window.location.origin}/share/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.info('Share link', url);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={f?.originalName || 'File details'} subtitle={f ? `${formatBytes(f.size)} · ${f.extension.toUpperCase()} · uploaded ${formatDate(f.createdAt)}` : ''} size="lg">
      <div className="mb-5 flex gap-1 border-b border-line">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition ${tab === id ? 'border-accent text-sky-300' : 'border-transparent text-muted hover:text-slate-200'}`}>
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {tab === 'details' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              ['Owner', details?.file?.ownerId || '—'],
              ['Status', f?.status],
              ['Size', formatBytes(f?.size)],
              ['Downloads', f?.downloadCount ?? 0],
              ['SHA-256', f?.sha256],
              ['Storage', 'AES-256-GCM encrypted'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-line bg-panel2/40 px-3 py-2.5">
                <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
                <p className="mt-1 break-all text-xs text-slate-200">{value}</p>
              </div>
            ))}
          </div>
          {isManager && (
            <div className="flex items-end gap-2">
              <Field label="Rename file" className="flex-1"><Input value={newName} onChange={(e) => setNewName(e.target.value)} /></Field>
              <Button loading={busy} onClick={() => run(() => fileService.update(f._id, { originalName: newName }), 'File renamed')}><Pencil className="h-4 w-4" /> Save</Button>
            </div>
          )}
          {isManager && (
            <div className="border-t border-line pt-4">
              <Button variant="danger" loading={busy} onClick={async () => {
                if (!(await confirm({ title: 'Delete this file?', message: 'The file will be hidden from your workspace and all share links will be revoked.', destructive: true, confirmLabel: 'Delete file' }))) return;
                await run(() => fileService.remove(f._id), 'File deleted');
                onClose();
              }}><Trash2 className="h-4 w-4" /> Delete file</Button>
            </div>
          )}
        </div>
      )}

      {tab === 'sharing' && (
        <div className="space-y-5">
          <div className="rounded-lg border border-line bg-panel2/40 p-4">
            <h3 className="text-xs font-semibold text-slate-200">Who has access</h3>
            <div className="mt-3 space-y-2">
              {(details?.permissions || []).length === 0 && <p className="text-xs text-muted">No direct shares yet.</p>}
              {details?.permissions.map((permission) => (
                <div key={permission.userId} className="flex flex-wrap items-center gap-2 rounded-lg bg-base/50 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs text-slate-200">{permission.name || 'Team member'}</span>
                    <span className="block truncate text-[11px] text-muted">{permission.email}</span>
                  </span>
                  <Badge color={permission.access === 'EDITOR' ? 'sky' : 'slate'}>{permission.access}</Badge>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run(() => fileService.changePermission(f._id, permission.userId, permission.access === 'EDITOR' ? 'VIEWER' : 'EDITOR'), 'Permission updated')}
                    className="text-[11px] text-accent hover:underline"
                  >
                    Make {permission.access === 'EDITOR' ? 'viewer' : 'editor'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (!(await confirm({ title: 'Revoke access?', message: `${permission.email} will lose access to this file.`, destructive: true, confirmLabel: 'Revoke' }))) return;
                      await run(() => fileService.revoke(f._id, permission.userId), 'Access revoked');
                    }}
                    className="text-[11px] text-red-400 hover:underline"
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          </div>
          {isManager && (
            <div className="rounded-lg border border-line bg-panel2/40 p-4">
              <h3 className="mb-3 text-xs font-semibold text-slate-200">Share with a teammate</h3>
              <div className="grid gap-3 sm:grid-cols-[1fr_140px_auto]">
                <Select value={selectedUser} onChange={(e) => setSelectedUser(e.target.value)}>
                  <option value="">Select a member…</option>
                  {users.filter((u) => u._id !== details?.file?.ownerId).map((u) => <option key={u._id} value={u._id}>{u.name} · {u.email}</option>)}
                </Select>
                <Select value={access} onChange={(e) => setAccess(e.target.value)}>
                  <option value="VIEWER">Viewer</option>
                  <option value="EDITOR">Editor</option>
                </Select>
                <Button variant="primary" loading={busy} disabled={!selectedUser} onClick={() => run(() => fileService.grant(f._id, selectedUser, access), 'File shared')}>
                  <Share2 className="h-4 w-4" /> Share
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'links' && (
        <div className="space-y-5">
          <div className="rounded-lg border border-line bg-panel2/40 p-4">
            <h3 className="mb-3 text-xs font-semibold text-slate-200">Create an expiring link</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Expires in (hours)"><Input type="number" min="1" max="2160" value={hours} onChange={(e) => setHours(Number(e.target.value))} /></Field>
              <Field label="Max downloads"><Input type="number" min="1" placeholder="Unlimited" value={maxDownloads} onChange={(e) => setMaxDownloads(e.target.value)} /></Field>
              <Field label="Password (optional)"><Input type="password" value={linkPassword} onChange={(e) => setLinkPassword(e.target.value)} placeholder="Optional" /></Field>
            </div>
            <div className="mt-3 flex justify-end">
              <Button variant="primary" loading={busy} disabled={!isManager} onClick={() => run(async () => {
                const created = await fileService.createLink(f._id, {
                  expiresInHours: hours,
                  password: linkPassword || undefined,
                  maxDownloads: maxDownloads ? Number(maxDownloads) : null,
                });
                await copyLink(created.link?.token || created.token);
                setLinkPassword('');
              }, 'Share link created')}><Link2 className="h-4 w-4" /> Create link</Button>
            </div>
            {!isManager && <p className="mt-2 text-[11px] text-amber-300">Employees cannot create share links.</p>}
          </div>

          <div className="space-y-2">
            {(details?.links || []).length === 0 && <p className="text-xs text-muted">No active share links for this file.</p>}
            {details?.links.map((link) => (
              <div key={link._id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-base/40 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-200">Expires {formatDate(link.expiresAt)} · {link.downloadCount}/{link.maxDownloads || '∞'} downloads</p>
                  <p className="text-[11px] text-muted">{link.hasPassword ? 'Password protected' : 'No password'}</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => platformService.revokeLink(link._id).then(() => { toast.success('Link revoked'); load(); onChanged?.(); }).catch((e) => toast.error('Failed', errorMessage(e)))}>
                  <Trash2 className="h-3.5 w-3.5" /> Revoke
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
