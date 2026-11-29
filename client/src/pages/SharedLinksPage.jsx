import { useState } from 'react';
import { Link2, ShieldCheck, Trash2, Clock, Download } from 'lucide-react';
import { Badge, StatusBadge } from '../components/common/Badge';
import { EmptyState, TableSkeleton, ErrorState } from '../components/common/Feedback';
import Pagination from '../components/common/Pagination';
import { useResource } from '../hooks/useResource';
import { platformService } from '../services/platformService';
import { useUI } from '../context/UIContext';
import { formatDate, timeAgo } from '../utils/format';
import { errorMessage } from '../services/api';

export default function SharedLinksPage() {
  const { toast, confirm } = useUI();
  const [page, setPage] = useState(1);
  const links = useResource(() => platformService.links({ page, limit: 20 }), [page]);

  async function revoke(link) {
    if (!(await confirm({ title: 'Revoke this link?', message: 'Anyone holding the link will immediately lose access.', destructive: true, confirmLabel: 'Revoke link' }))) return;
    try {
      await platformService.revokeLink(link.id);
      toast.success('Share link revoked');
      links.reload();
    } catch (error) {
      toast.error('Could not revoke link', errorMessage(error));
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">Shared Links</h1>
        <p className="mt-1 text-sm text-muted">Expiring, password-protected links created for your files.</p>
      </div>
      <div className="flex items-start gap-3 rounded-lg border border-sky-500/20 bg-sky-500/5 px-4 py-3 text-xs text-sky-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Only a hash of each link token is stored. The full token is shown once when the link is created and cannot be recovered later.</p>
      </div>
      <div className="card overflow-hidden">
        {links.error ? <ErrorState message={links.error} onRetry={links.reload} /> : links.loading ? <TableSkeleton columns={6} /> : (links.data?.links?.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr>
                <th className="th">File</th><th className="th">Status</th><th className="th">Expires</th>
                <th className="th">Downloads</th><th className="th">Protection</th><th className="th w-16" />
              </tr></thead>
              <tbody>
                {links.data.links.map((link) => (
                  <tr key={link.id} className="tr-hover">
                    <td className="td"><p className="max-w-[240px] truncate text-sm text-slate-200" title={link.fileName}>{link.fileName}</p><p className="text-[11px] text-muted">Created {timeAgo(link.createdAt)}</p></td>
                    <td className="td"><StatusBadge status={link.revokedAt ? 'REVOKED' : link.isActive ? 'ACTIVE' : 'EXPIRED'} /></td>
                    <td className="td whitespace-nowrap text-xs text-muted"><Clock className="mr-1 inline h-3.5 w-3.5" />{formatDate(link.expiresAt)}</td>
                    <td className="td text-xs text-slate-300"><Download className="mr-1 inline h-3.5 w-3.5" />{link.downloadCount}{link.maxDownloads ? ` / ${link.maxDownloads}` : ''}</td>
                    <td className="td"><Badge color={link.hasPassword ? 'green' : 'slate'}>{link.hasPassword ? 'Password' : 'Open'}</Badge></td>
                    <td className="td">
                      <button onClick={() => revoke(link)} disabled={Boolean(link.revokedAt)} className="rounded-md p-1.5 text-muted hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40" title="Revoke link"><Trash2 className="h-4 w-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon={Link2} title="No share links" message="Create a link from any file's details panel to share it externally." />)}
        <Pagination page={page} pages={links.data?.pages || 1} total={links.data?.total || 0} onChange={setPage} />
      </div>
    </div>
  );
}
