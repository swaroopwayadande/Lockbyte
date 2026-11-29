import { Download, Eye, File as FileIcon, MoreHorizontal, Pencil, Share2, Star, Trash2, Link2, ShieldCheck } from 'lucide-react';
import { formatBytes, formatDate, fileIconColor } from '../../utils/format';
import { Badge, StatusBadge } from '../common/Badge';
import { EmptyState, TableSkeleton } from '../common/Feedback';

export default function FileTable({
  files = [], loading = false, onOpen, onDownload, onDelete, onShare, onLink, onRename, onStar, showOwner = false, emptyMessage,
}) {
  if (loading) return <TableSkeleton columns={showOwner ? 7 : 6} />;
  if (!files.length) return <EmptyState icon={FileIcon} title="No files found" message={emptyMessage || 'Upload a file or adjust your filters to get started.'} />;

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th className="th">Name</th>
            {showOwner && <th className="th">Owner</th>}
            <th className="th">Size</th>
            <th className="th">Type</th>
            <th className="th">Status</th>
            <th className="th">Uploaded</th>
            <th className="th w-12"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {files.map((file) => (
            <tr key={file._id} className="tr-hover group">
              <td className="td">
                <button type="button" onClick={() => onOpen?.(file)} className="flex min-w-0 max-w-[320px] items-center gap-3 text-left">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-panel2 ${fileIconColor(file.extension)}`}>
                    <FileIcon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-800 group-hover:text-accent" title={file.originalName}>{file.originalName}</span>
                    <span className="block text-[11px] text-muted uppercase">{file.extension}</span>
                  </span>
                </button>
              </td>
              {showOwner && <td className="td"><span className="block max-w-[160px] truncate text-xs text-slate-700">{file.ownerId?.name || '—'}</span><span className="block max-w-[160px] truncate text-[11px] text-muted">{file.ownerId?.email}</span></td>}
              <td className="td whitespace-nowrap text-xs text-slate-700">{formatBytes(file.size)}</td>
              <td className="td"><Badge className="uppercase">{file.extension}</Badge></td>
              <td className="td"><StatusBadge status={file.status} /></td>
              <td className="td whitespace-nowrap text-xs text-muted">{formatDate(file.createdAt)}</td>
              <td className="td">
                <div className="flex items-center justify-end gap-0.5">
                  {onStar && (
                    <button onClick={() => onStar(file)} title={file.isStarred ? 'Unstar' : 'Star'} className="rounded-md p-1.5 text-muted hover:bg-slate-100 hover:text-amber-700">
                      <Star className={`h-4 w-4 ${file.isStarred ? 'fill-amber-300 text-amber-700' : ''}`} />
                    </button>
                  )}
                  {onDownload && <button onClick={() => onDownload(file)} title="Download" className="rounded-md p-1.5 text-muted hover:bg-slate-100 hover:text-accent"><Download className="h-4 w-4" /></button>}
                  {onOpen && <button onClick={() => onOpen(file)} title="Details" className="rounded-md p-1.5 text-muted hover:bg-slate-100 hover:text-slate-900"><Eye className="h-4 w-4" /></button>}
                  {onShare && <button onClick={() => onShare(file)} title="Share" className="rounded-md p-1.5 text-muted hover:bg-slate-100 hover:text-accent"><Share2 className="h-4 w-4" /></button>}
                  {onLink && <button onClick={() => onLink(file)} title="Create share link" className="rounded-md p-1.5 text-muted hover:bg-slate-100 hover:text-violet-700"><Link2 className="h-4 w-4" /></button>}
                  {onRename && <button onClick={() => onRename(file)} title="Rename" className="rounded-md p-1.5 text-muted hover:bg-slate-100 hover:text-slate-900"><Pencil className="h-4 w-4" /></button>}
                  {onDelete && <button onClick={() => onDelete(file)} title="Delete" className="rounded-md p-1.5 text-muted hover:bg-red-500/10 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>}
                  {!onDelete && !onShare && <span className="p-1.5 text-slate-600"><MoreHorizontal className="h-4 w-4" /></span>}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
