import { useState } from 'react';
import { ScrollText, Download, Filter } from 'lucide-react';
import { Badge } from '../components/common/Badge';
import { EmptyState, ErrorState, TableSkeleton } from '../components/common/Feedback';
import Pagination from '../components/common/Pagination';
import Button from '../components/common/Button';
import { Field, Input, SearchInput, Select } from '../components/common/Fields';
import { useResource } from '../hooks/useResource';
import { platformService } from '../services/platformService';
import { formatDate } from '../utils/format';

export default function ActivityLogsPage() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [result, setResult] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const params = {
    page,
    limit: 25,
    ...(action ? { action } : {}),
    ...(result ? { result } : {}),
    ...(from ? { from: new Date(from).toISOString() } : {}),
    ...(to ? { to: new Date(to).toISOString() } : {}),
  };
  const logs = useResource(() => platformService.audit(params), [page, action, result, from, to]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">Activity Logs</h1>
          <p className="mt-1 text-sm text-muted">Append-only audit trail of sensitive operations across your organization.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setShowFilters((v) => !v)}><Filter className="h-4 w-4" /> Filters</Button>
          <a href={`${import.meta.env.VITE_API_URL || 'http://localhost:5000/api'}/audit/export`} className="btn-secondary"><Download className="h-4 w-4" /> Export CSV</a>
        </div>
      </div>

      {showFilters && (
        <div className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Action"><Input value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} placeholder="e.g. FILE_UPLOADED" /></Field>
          <Field label="Result"><Select value={result} onChange={(e) => { setResult(e.target.value); setPage(1); }}><option value="">All</option><option value="success">Success</option><option value="failure">Failure</option></Select></Field>
          <Field label="From"><Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></Field>
          <Field label="To"><Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></Field>
        </div>
      )}

      <div className="flex items-center gap-2 text-xs text-muted"><SearchInput value={action} onChange={(v) => { setAction(v); setPage(1); }} placeholder="Quick filter by action…" className="max-w-sm" /></div>

      <div className="card overflow-hidden">
        {logs.error ? <ErrorState message={logs.error} onRetry={logs.reload} /> : logs.loading ? <TableSkeleton columns={6} /> : (logs.data?.logs?.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th className="th">When</th><th className="th">Action</th><th className="th">User</th><th className="th">Resource</th><th className="th">Result</th><th className="th">IP</th></tr></thead>
            <tbody>
              {logs.data.logs.map((log) => (
                <tr key={log._id} className="tr-hover">
                  <td className="td whitespace-nowrap text-xs text-muted">{formatDate(log.happenedAt)}</td>
                  <td className="td"><span className="font-mono text-xs text-slate-200">{log.action.replaceAll('_', ' ')}</span></td>
                  <td className="td"><span className="block max-w-[180px] truncate text-xs text-slate-300">{log.userEmail || 'System'}</span></td>
                  <td className="td"><span className="block max-w-[180px] truncate text-xs text-slate-300">{log.resourceType || '—'}</span><span className="block max-w-[180px] truncate font-mono text-[10px] text-muted">{log.resourceId || ''}</span></td>
                  <td className="td"><Badge color={log.result === 'success' ? 'green' : 'red'}>{log.result}</Badge></td>
                  <td className="td font-mono text-[11px] text-muted">{log.ip || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <EmptyState icon={ScrollText} title="No audit records" message="Sensitive operations will appear here as they happen." />)}
        <Pagination page={page} pages={logs.data?.pages || 1} total={logs.data?.total || 0} onChange={setPage} />
      </div>
    </div>
  );
}
