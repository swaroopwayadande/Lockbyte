import { useState } from 'react';
import { FileText, Link2, Bug, Ban, KeyRound } from 'lucide-react';
import { Badge, StatusBadge } from '../../components/common/Badge';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/common/Feedback';
import Pagination from '../../components/common/Pagination';
import Button from '../../components/common/Button';
import { useResource } from '../../hooks/useResource';
import { platformService } from '../../services/platformService';
import { useUI } from '../../context/UIContext';
import { formatBytes, formatDate } from '../../utils/format';
import { errorMessage } from '../../services/api';

const TABS = [
  { id: 'files', label: 'Organization files', icon: FileText },
  { id: 'links', label: 'Share links', icon: Link2 },
  { id: 'scans', label: 'Malware scans', icon: Bug },
];

export default function AdminFilesPage() {
  const { toast, confirm } = useUI();
  const [tab, setTab] = useState('files');
  const [page, setPage] = useState(1);
  const files = useResource(() => platformService.adminFiles({ page, limit: 20 }), [page, tab]);
  const links = useResource(() => platformService.adminLinks({ page, limit: 20 }), [page, tab]);
  const scans = useResource(() => platformService.adminScans({ page, limit: 20 }), [page, tab]);

  const active = tab === 'files' ? files : tab === 'links' ? links : scans;
  const hasError = files.error || links.error || scans.error;

  async function rotateKeys() {
    const ok = await confirm({
      title: 'Rotate encryption keys?',
      message: 'Every file key will be re-wrapped under the current master key. Encrypted contents are not changed.',
      confirmLabel: 'Rotate keys',
    });
    if (!ok) return;
    try {
      const result = await platformService.rotateKeys();
      toast.success(`Rotated ${result.rotated} file key${result.rotated === 1 ? '' : 's'}`);
      files.reload();
    } catch (error) {
      toast.error('Key rotation failed', errorMessage(error));
    }
  }

  async function revoke(link) {
    if (!(await confirm({ title: 'Revoke this link?', message: 'The link will stop working immediately.', destructive: true, confirmLabel: 'Revoke' }))) return;
    try {
      await platformService.adminRevokeLink(link.id);
      toast.success('Share link revoked');
      links.reload();
    } catch (error) {
      toast.error('Failed to revoke', errorMessage(error));
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">File Monitor</h1>
        <p className="mt-1 text-sm text-muted">Review files, sharing permissions and malware scan results across the organization.</p>
      </div>
      <div className="flex justify-end">
        <Button variant="primary" onClick={rotateKeys}><KeyRound className="h-4 w-4" /> Rotate encryption keys</Button>
      </div>
      <div className="flex gap-1 border-b border-line">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => { setTab(id); setPage(1); }} className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-medium transition ${tab === id ? 'border-accent text-sky-300' : 'border-transparent text-muted hover:text-slate-200'}`}>
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {hasError ? <ErrorState message={files.error || links.error || scans.error} onRetry={active.reload} /> : (
        <div className="card overflow-hidden">
          {active.loading ? <TableSkeleton columns={6} /> : tab === 'files' ? (
            files.data?.files?.length ? (
              <div className="table-wrap"><table className="table">
                <thead><tr><th className="th">File</th><th className="th">Owner</th><th className="th">Size</th><th className="th">Status</th><th className="th">Uploaded</th></tr></thead>
                <tbody>{files.data.files.map((file) => (
                  <tr key={file._id} className="tr-hover">
                    <td className="td"><p className="max-w-[260px] truncate text-sm text-slate-200" title={file.originalName}>{file.originalName}</p><p className="text-[11px] uppercase text-muted">{file.extension}</p></td>
                    <td className="td"><span className="block max-w-[180px] truncate text-xs text-slate-300">{file.ownerId?.name || '—'}</span><span className="block max-w-[180px] truncate text-[11px] text-muted">{file.ownerId?.email}</span></td>
                    <td className="td text-xs text-slate-300">{formatBytes(file.size)}</td>
                    <td className="td"><StatusBadge status={file.status} /></td>
                    <td className="td whitespace-nowrap text-xs text-muted">{formatDate(file.createdAt)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <EmptyState icon={FileText} title="No files" />
          ) : tab === 'links' ? (
            links.data?.links?.length ? (
              <div className="table-wrap"><table className="table">
                <thead><tr><th className="th">File</th><th className="th">Status</th><th className="th">Expires</th><th className="th">Downloads</th><th className="th w-24" /></tr></thead>
                <tbody>{links.data.links.map((link) => (
                  <tr key={link.id} className="tr-hover">
                    <td className="td max-w-[260px] truncate text-sm text-slate-200">{link.fileName}</td>
                    <td className="td"><StatusBadge status={link.revokedAt ? 'REVOKED' : link.isActive ? 'ACTIVE' : 'EXPIRED'} /></td>
                    <td className="td whitespace-nowrap text-xs text-muted">{formatDate(link.expiresAt)}</td>
                    <td className="td text-xs text-slate-300">{link.downloadCount}{link.maxDownloads ? ` / ${link.maxDownloads}` : ''}</td>
                    <td className="td"><Button size="sm" variant="danger" disabled={Boolean(link.revokedAt)} onClick={() => revoke(link)}><Ban className="h-3.5 w-3.5" /> Revoke</Button></td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <EmptyState icon={Link2} title="No share links" />
          ) : (
            scans.data?.scans?.length ? (
              <div className="table-wrap"><table className="table">
                <thead><tr><th className="th">File</th><th className="th">Result</th><th className="th">Signature</th><th className="th">Duration</th><th className="th">Scanned</th></tr></thead>
                <tbody>{scans.data.scans.map((scan) => (
                  <tr key={scan._id} className="tr-hover">
                    <td className="td max-w-[220px] truncate text-sm text-slate-200">{scan.fileId?.originalName || 'deleted file'}</td>
                    <td className="td"><Badge color={['CLEAN', 'SKIPPED_DEV'].includes(scan.status) ? 'green' : scan.status === 'INFECTED' ? 'red' : 'amber'}>{scan.status.replaceAll('_', ' ')}</Badge></td>
                    <td className="td font-mono text-[11px] text-muted">{scan.signatureName || '—'}</td>
                    <td className="td text-xs text-slate-300">{scan.scanDurationMs != null ? `${scan.scanDurationMs}ms` : '—'}</td>
                    <td className="td whitespace-nowrap text-xs text-muted">{formatDate(scan.scannedAt || scan.createdAt)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <EmptyState icon={Bug} title="No scans recorded" />
          )}
          <Pagination page={page} pages={active.data?.pages || 1} total={active.data?.total || 0} onChange={setPage} />
        </div>
      )}
    </div>
  );
}
