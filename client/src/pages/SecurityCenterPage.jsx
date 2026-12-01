import { useState } from 'react';
import { ShieldCheck, ShieldAlert, Ban, ScrollText, Settings2, Bug } from 'lucide-react';
import StatCard from '../components/dashboard/StatCard';
import { EventsAreaChart, SeverityChart } from '../components/dashboard/SecurityCharts';
import { Badge, SeverityBadge } from '../components/common/Badge';
import { EmptyState, ErrorState, TableSkeleton } from '../components/common/Feedback';
import Pagination from '../components/common/Pagination';
import Modal from '../components/common/Modal';
import Button from '../components/common/Button';
import { Field, Input, Select, Textarea, SearchInput } from '../components/common/Fields';
import { useResource } from '../hooks/useResource';
import { platformService } from '../services/platformService';
import { useUI } from '../context/UIContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../services/api';
import { formatDate } from '../utils/format';

function StatGrid({ data, loading }) {
  if (loading) return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-[108px]" />)}</div>;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard icon={ShieldAlert} label="Total events" value={data?.total} tone="violet" hint="Rule-generated alerts" />
      <StatCard icon={Ban} label="Critical alerts" value={data?.critical} tone="red" onClick={undefined} />
      <StatCard icon={ScrollText} label="Failed logins" value={data?.failedLogins} tone="amber" hint="Rolling 30 days" />
      <StatCard icon={Bug} label="Malware detections" value={data?.malwareDetections} tone="green" />
    </div>
  );
}

export default function SecurityCenterPage() {
  const { toast } = useUI();
  const { isAdmin } = useAuth();
  const [page, setPage] = useState(1);
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [selected, setSelected] = useState(null);
  const [notes, setNotes] = useState('');
  const [newStatus, setNewStatus] = useState('OPEN');
  const [busy, setBusy] = useState(false);
  const [showRules, setShowRules] = useState(false);

  const stats = useResource(() => platformService.securityStats(), []);
  const events = useResource(() => platformService.events({ page, limit: 20, ...(severity ? { severity } : {}), ...(status ? { status } : {}), ...(type ? { type } : {}) }), [page, severity, status, type]);
  const rules = useResource(() => platformService.rules(), [showRules]);
  const scanner = useResource(() => (isAdmin ? platformService.scannerHealth() : Promise.resolve(null)), [isAdmin]);
  const monitoring = useResource(() => (isAdmin ? platformService.monitorHealth() : Promise.resolve(null)), [isAdmin]);
  const backups = useResource(() => (isAdmin ? platformService.backupStatus() : Promise.resolve(null)), [isAdmin]);

  function openEvent(event) {
    setSelected(event);
    setNotes(event.resolutionNotes || '');
    setNewStatus(event.status);
  }

  async function saveEvent() {
    setBusy(true);
    try {
      await platformService.updateEvent(selected._id, { status: newStatus, notes });
      toast.success('Security event updated');
      setSelected(null);
      events.reload();
      stats.reload();
    } catch (error) {
      toast.error('Update failed', errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function toggleRule(rule) {
    try {
      await platformService.updateRule(rule._id, { enabled: !rule.enabled });
      toast.success(`Rule ${rule.enabled ? 'disabled' : 'enabled'}`);
      rules.reload();
    } catch (error) {
      toast.error('Could not update rule', errorMessage(error));
    }
  }

  if (stats.error || events.error) return <ErrorState message={stats.error || events.error} onRetry={() => { stats.reload(); events.reload(); }} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Security Center</h1>
          <p className="mt-1 text-sm text-muted">Rule-based detection alerts generated from real authentication, file and account activity.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setShowRules((v) => !v)}><Settings2 className="h-4 w-4" /> Detection rules</Button>
          <Button onClick={() => { stats.reload(); events.reload(); }}>Refresh</Button>
        </div>
      </div>

      <div className="rounded-lg border border-sky-500/20 bg-sky-500/5 px-4 py-3 text-xs text-sky-800">
        These alerts use configurable deterministic thresholds — they are heuristics, not behavioural or machine-learning detection.
      </div>

      <StatGrid data={stats.data} loading={stats.loading} />

      {isAdmin && (
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="card p-4">
            <p className="text-xs font-semibold text-slate-900">Malware scanner</p>
            <p className="mt-2 text-sm">
              {scanner.loading ? <span className="text-muted">Checking…</span> : scanner.error ? <Badge color="red">Unavailable</Badge> : (
                <Badge color={scanner.data?.reachable ? 'green' : 'red'} dot>
                  {scanner.data?.reachable ? 'Healthy' : 'Offline'}
                </Badge>
              )}
            </p>
            <p className="mt-2 text-[11px] text-muted">
              {scanner.data?.engineVersion ? `ClamAV ${scanner.data.engineVersion} · signatures ${scanner.data.signatureVersion}` : scanner.data?.error || 'No scanner data'}
            </p>
            <p className="mt-1 text-[11px] text-muted">Queue: {scanner.data?.queue?.pending ?? 0} pending · {scanner.data?.queue?.active ?? 0} active</p>
          </div>
          <div className="card p-4">
            <p className="text-xs font-semibold text-slate-900">Process monitor</p>
            <p className="mt-2 text-sm">
              {monitoring.loading ? <span className="text-muted">Checking…</span> : monitoring.error || !monitoring.data?.available ? <Badge color="red">Unavailable</Badge> : (
                <Badge color={monitoring.data?.healthy ? 'green' : 'amber'} dot>{monitoring.data?.healthy ? 'Running' : 'Degraded'}</Badge>
              )}
            </p>
            <p className="mt-2 text-[11px] text-muted">
              {monitoring.data?.collector ? `Collector: ${monitoring.data.collector}` : monitoring.data?.error || 'No monitor data'}
            </p>
            <p className="mt-1 text-[11px] text-muted">{stats.data?.processAlerts ?? 0} high-severity process alerts</p>
          </div>
          <div className="card p-4">
            <p className="text-xs font-semibold text-slate-900">Backups</p>
            <p className="mt-2 text-sm">
              {backups.loading ? <span className="text-muted">Checking…</span> : !backups.data?.available ? <Badge color="red">Unavailable</Badge> : (
                <Badge color={backups.data?.lastSuccess ? 'green' : 'amber'} dot>
                  {backups.data?.lastSuccess ? 'Last backup verified' : 'No successful backup'}
                </Badge>
              )}
            </p>
            <p className="mt-2 text-[11px] text-muted">{backups.data?.lastSuccess?.createdAt ? `Last: ${formatDate(backups.data.lastSuccess.createdAt)}` : backups.data?.error || 'No backup data'}</p>
            <p className="mt-1 text-[11px] text-muted">{backups.data?.failedBackups ?? 0} failed backups</p>
          </div>
        </div>
      )}

      {isAdmin && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => { stats.reload(); events.reload(); scanner.reload(); monitoring.reload(); backups.reload(); }}>Refresh health</Button>
        </div>
      )}

      {showRules && (
        <div className="card overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">Configured detection rules</h2>
            <p className="mt-0.5 text-xs text-muted">Thresholds are read from the database on every evaluation.</p>
          </div>
          {rules.loading ? <TableSkeleton columns={5} /> : (
            <div className="table-wrap"><table className="table">
              <thead><tr><th className="th">Rule</th><th className="th">Severity</th><th className="th">Threshold</th><th className="th">Window</th><th className="th w-24">Enabled</th></tr></thead>
              <tbody>
                {rules.data?.rules.map((rule) => (
                  <tr key={rule._id} className="tr-hover">
                    <td className="td font-mono text-xs text-slate-800">{rule.type.replaceAll('_', ' ')}</td>
                    <td className="td"><SeverityBadge severity={rule.severity} /></td>
                    <td className="td text-xs text-slate-700">{rule.threshold} event{rule.threshold === 1 ? '' : 's'}</td>
                    <td className="td text-xs text-muted">{Math.round(rule.windowMs / 60000)} min</td>
                    <td className="td"><button onClick={() => toggleRule(rule)} className={`badge border ${rule.enabled ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700' : 'border-line text-muted'}`}>{rule.enabled ? 'Enabled' : 'Disabled'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2"><h2 className="mb-4 text-sm font-semibold text-slate-900">Events over time</h2>{stats.loading ? <div className="skeleton h-56" /> : <EventsAreaChart data={stats.data?.timeline || []} />}</div>
        <div className="card p-5"><h2 className="mb-4 text-sm font-semibold text-slate-900">Severity distribution</h2>{stats.loading ? <div className="skeleton h-56" /> : <SeverityChart severity={stats.data?.severity || {}} />}</div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap gap-3 border-b border-line p-4">
          <SearchInput value={type} onChange={(v) => { setType(v); setPage(1); }} placeholder="Filter by rule type…" className="min-w-[200px] flex-1" />
          <Select value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }} className="w-40">
            <option value="">All severities</option>{['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'].map((s) => <option key={s}>{s}</option>)}
          </Select>
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-40">
            <option value="">All statuses</option><option value="OPEN">Open</option><option value="INVESTIGATING">Investigating</option><option value="RESOLVED">Resolved</option>
          </Select>
        </div>
        {events.loading ? <TableSkeleton columns={6} /> : (events.data?.events?.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th className="th">Event</th><th className="th">Severity</th><th className="th">User / IP</th><th className="th">Status</th><th className="th">When</th><th className="th w-16" /></tr></thead>
            <tbody>
              {events.data.events.map((event) => (
                <tr key={event._id} className="tr-hover">
                  <td className="td"><p className="max-w-[280px] truncate text-sm text-slate-800">{event.title}</p><p className="max-w-[280px] truncate text-[11px] text-muted">{event.description}</p></td>
                  <td className="td"><SeverityBadge severity={event.severity} /></td>
                  <td className="td text-xs text-slate-700">{event.userEmail || event.ip || '—'}</td>
                  <td className="td"><Badge color={event.status === 'RESOLVED' ? 'green' : event.status === 'OPEN' ? 'amber' : 'sky'}>{event.status}</Badge></td>
                  <td className="td whitespace-nowrap text-xs text-muted">{formatDate(event.occurredAt)}</td>
                  <td className="td"><button onClick={() => openEvent(event)} className="btn-ghost text-xs">Review</button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <EmptyState icon={ShieldCheck} title="No matching alerts" message="Detection rules have not flagged any activity matching these filters." />)}
        <Pagination page={page} pages={events.data?.pages || 1} total={events.data?.total || 0} onChange={setPage} />
      </div>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.title} subtitle={selected ? formatDate(selected.occurredAt) : ''} size="md" footer={<><Button onClick={() => setSelected(null)}>Cancel</Button><Button variant="primary" loading={busy} onClick={saveEvent}>Save update</Button></>}>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <SeverityBadge severity={selected?.severity} />
            <Badge>{selected?.type?.replaceAll('_', ' ')}</Badge>
            <Badge color="slate">IP: {selected?.ip || '—'}</Badge>
          </div>
          <p className="text-sm leading-relaxed text-slate-700">{selected?.description}</p>
          {selected?.metadata && <pre className="overflow-x-auto rounded-lg border border-line bg-base/60 p-3 text-[11px] text-muted">{JSON.stringify(selected.metadata, null, 2)}</pre>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Incident status"><Select value={newStatus} onChange={(e) => setNewStatus(e.target.value)}><option value="OPEN">Open</option><option value="INVESTIGATING">Investigating</option><option value="RESOLVED">Resolved</option></Select></Field>
            <Field label="User"><Input value={selected?.userEmail || 'System'} disabled /></Field>
          </div>
          <Field label="Investigation notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Document findings and actions taken…" /></Field>
        </div>
      </Modal>
    </div>
  );
}
