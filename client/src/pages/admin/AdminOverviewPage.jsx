import { Link } from 'react-router-dom';
import { UsersRound, FileText, HardDrive, Link2, ShieldAlert, Bug, ArrowRight } from 'lucide-react';
import StatCard from '../../components/dashboard/StatCard';
import { ActivityBarChart } from '../../components/dashboard/SecurityCharts';
import { Badge } from '../../components/common/Badge';
import { Skeleton, ErrorState, EmptyState } from '../../components/common/Feedback';
import { useResource } from '../../hooks/useResource';
import { platformService } from '../../services/platformService';
import { formatBytes, formatDate } from '../../utils/format';

export default function AdminOverviewPage() {
  const data = useResource(() => platformService.adminOverview(), []);
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;

  const d = data.data || {};
  const actionCounts = Object.entries(
    (d.recentActivity || []).reduce((acc, log) => { acc[log.action] = (acc[log.action] || 0) + 1; return acc; }, {})
  ).map(([name, count]) => ({ name: name.replaceAll('_', ' ').slice(0, 16), count }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">Administration</h1>
        <p className="mt-1 text-sm text-muted">Organization-wide visibility and controls.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.loading ? [1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[108px]" />) : (
          <>
            <Link to="/app/admin/users"><StatCard icon={UsersRound} label="Total users" value={d.users} tone="accent" /></Link>
            <Link to="/app/admin/files"><StatCard icon={FileText} label="Active files" value={d.files} tone="green" /></Link>
            <StatCard icon={HardDrive} label="Storage used" value={formatBytes(d.storageBytes)} tone="violet" hint="Encrypted at rest" />
            <Link to="/app/admin/files"><StatCard icon={Link2} label="Active share links" value={d.activeLinks} tone="accent" /></Link>
          </>
        )}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-sm font-semibold text-slate-100">Recent activity volume</h2><Badge color="sky">Last {d.recentActivity?.length || 0} events</Badge></div>
          {data.loading ? <Skeleton className="h-56" /> : <ActivityBarChart data={actionCounts} />}
        </div>
        <div className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-100">Risk indicators</h2>
          {data.loading ? <Skeleton className="h-40" /> : (
            <div className="space-y-3">
              <Link to="/app/admin/security" className="flex items-center gap-3 rounded-lg border border-line bg-panel2/40 p-3 transition hover:border-red-500/30">
                <ShieldAlert className="h-5 w-5 text-red-400" /><span className="text-xs text-slate-200">Open security alerts</span><span className="ml-auto text-lg font-semibold text-slate-100">{d.alerts}</span>
              </Link>
              <div className="flex items-center gap-3 rounded-lg border border-line bg-panel2/40 p-3">
                <Bug className="h-5 w-5 text-amber-400" /><span className="text-xs text-slate-200">Malware blocked</span><span className="ml-auto text-lg font-semibold text-slate-100">{d.malwareDetections}</span>
              </div>
              {Object.entries(d.filesByStatus || {}).map(([status, count]) => (
                <div key={status} className="flex items-center gap-3 rounded-lg border border-line bg-panel2/30 p-3">
                  <FileText className="h-4 w-4 text-muted" /><span className="text-xs text-slate-300">Files · {status}</span><span className="ml-auto text-sm font-medium text-slate-100">{count}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-100">Latest activity</h2>
          <Link to="/app/activity" className="flex items-center gap-1 text-xs text-accent hover:underline">Full audit log <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
        {data.loading ? <Skeleton className="m-5 h-40" /> : (d.recentActivity?.length ? (
          <div className="divide-y divide-line/60">
            {d.recentActivity.map((log) => (
              <div key={log._id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-xs">
                <span className="font-mono text-slate-200">{log.action.replaceAll('_', ' ')}</span>
                <Badge color={log.result === 'success' ? 'green' : 'red'}>{log.result}</Badge>
                <span className="min-w-0 flex-1 truncate text-muted">{log.userEmail || 'System'} · {log.resourceType || '—'}</span>
                <span className="whitespace-nowrap text-slate-600">{formatDate(log.happenedAt)}</span>
              </div>
            ))}
          </div>
        ) : <EmptyState title="No activity yet" />)}
      </div>
    </div>
  );
}
