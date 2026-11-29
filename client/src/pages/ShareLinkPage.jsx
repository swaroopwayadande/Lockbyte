import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { FileText, Download, LockKeyhole, Clock, AlertTriangle } from 'lucide-react';
import Logo from '../components/common/Logo';
import { useResource } from '../hooks/useResource';
import { platformService } from '../services/platformService';
import { errorMessage } from '../services/api';
import { Badge } from '../components/common/Badge';
import Button from '../components/common/Button';
import { Field, Input } from '../components/common/Fields';
import { formatBytes, formatDate } from '../utils/format';
import { useUI } from '../context/UIContext';

export default function ShareLinkPage() {
  const { token } = useParams();
  const { toast } = useUI();
  const metadata = useResource(() => platformService.linkMetadata(token), [token]);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function download() {
    setBusy(true);
    setError('');
    try {
      const blob = await platformService.linkDownload(token, password || undefined);
      const url = URL.createObjectURL(new Blob([blob]));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = metadata.data?.file?.name || 'download';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success('Download started');
      metadata.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const data = metadata.data || {};

  return (
    <div className="flex min-h-screen items-center justify-center bg-base px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex items-center justify-center gap-2">
          <Logo size={26} className="text-accent" /><span className="text-base font-semibold text-slate-100">Lockbyte</span>
        </div>
        <div className="card p-6">
          {metadata.loading ? (
            <div className="space-y-4"><div className="skeleton h-8 w-2/3" /><div className="skeleton h-20" /><div className="skeleton h-10" /></div>
          ) : metadata.error ? (
            <div className="py-8 text-center"><AlertTriangle className="mx-auto h-8 w-8 text-red-400" /><h1 className="mt-4 text-lg font-semibold text-slate-100">Link unavailable</h1><p className="mt-2 text-sm text-muted">{metadata.error}</p></div>
          ) : (
            <>
              <div className="flex items-start gap-4">
                <div className="rounded-xl border border-line bg-panel2 p-3 text-accent"><FileText className="h-6 w-6" /></div>
                <div className="min-w-0 flex-1">
                  <h1 className="break-words text-lg font-semibold text-slate-100">{data.file?.name || 'File no longer available'}</h1>
                  <p className="mt-1 text-xs text-muted">{data.file ? `${formatBytes(data.file.size)} · ${data.file.extension.toUpperCase()}` : 'The owner may have removed it.'}</p>
                </div>
                <Badge color={data.state === 'ACTIVE' ? 'green' : 'red'}>{data.state?.replaceAll('_', ' ')}</Badge>
              </div>

              <div className="mt-5 flex items-center gap-2 rounded-lg border border-line bg-panel2/40 px-3 py-2.5 text-xs text-muted">
                <Clock className="h-4 w-4" /> Expires {formatDate(data.expiresAt)}
              </div>

              {error && <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs text-red-300">{error}</div>}

              {data.state === 'ACTIVE' && (
                <div className="mt-6 space-y-4">
                  {data.requiresPassword && (
                    <Field label="Link password"><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter password to download" /></Field>
                  )}
                  <Button variant="primary" className="w-full" loading={busy} onClick={download}>
                    <Download className="h-4 w-4" /> Download file
                  </Button>
                  {data.requiresPassword && <p className="flex items-center justify-center gap-1 text-[11px] text-muted"><LockKeyhole className="h-3 w-3" /> This link is password protected.</p>}
                </div>
              )}
              {data.state !== 'ACTIVE' && (
                <div className="mt-6 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                  This link is no longer valid. Ask the owner for a new one.
                </div>
              )}
            </>
          )}
        </div>
        <p className="mt-5 text-center text-[11px] text-slate-600">Shared securely through Lockbyte · token-gated access, never a public file URL</p>
      </div>
    </div>
  );
}
