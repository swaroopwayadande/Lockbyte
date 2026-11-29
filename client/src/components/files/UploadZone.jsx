import { useRef, useState } from 'react';
import { UploadCloud, X, FileText, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { formatBytes } from '../../utils/format';

const STATE_ICON = {
  ready: FileText,
  uploading: Loader2,
  done: CheckCircle2,
  error: AlertTriangle,
};

export default function UploadZone({ onUpload, disabled, accepted }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState([]);
  const [progress, setProgress] = useState(0);

  function addFiles(list) {
    const incoming = Array.from(list || []).map((file) => ({ file, state: 'ready' }));
    setQueue((current) => [...current, ...incoming]);
  }

  async function start() {
    if (!queue.length) return;
    const files = queue.filter((item) => item.state === 'ready').map((item) => item.file);
    if (!files.length) return;
    setQueue((current) => current.map((item) => (item.state === 'ready' ? { ...item, state: 'uploading' } : item)));
    try {
      const result = await onUpload(files, (percent) => setProgress(percent));
      setQueue((current) => current.map((item) => {
        if (item.state !== 'uploading') return item;
        const entry = result?.results?.find((r) => r.file?.originalName === item.file.name || r.name === item.file.name);
        if (entry?.rejected) return { ...item, state: 'error', note: entry.reason };
        if (entry?.duplicate) return { ...item, state: 'done', note: 'Already uploaded' };
        return { ...item, state: 'done', note: result?.warning || null };
      }));
    } catch (error) {
      setQueue((current) => current.map((item) => (item.state === 'uploading' ? { ...item, state: 'error', note: error?.response?.data?.error || 'Upload failed' } : item)));
    } finally {
      setProgress(0);
    }
  }

  return (
    <div className="space-y-4">
      <div
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}
        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-9 text-center transition ${dragging ? 'border-accent bg-accent/5' : 'border-line bg-panel2/30'}`}
      >
        <div className="mb-3 rounded-xl border border-line bg-panel p-3 text-accent"><UploadCloud className="h-6 w-6" /></div>
        <p className="text-sm font-medium text-slate-800">Drop files here to upload</p>
        <p className="mt-1 text-xs text-muted">Files are quarantined, scanned, then encrypted at rest.</p>
        <button type="button" onClick={() => inputRef.current?.click()} disabled={disabled} className="btn-secondary mt-4">
          Browse files
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={accepted}
          className="hidden"
          onChange={(event) => addFiles(event.target.files)}
          aria-label="Choose files to upload"
        />
      </div>

      {queue.length > 0 && (
        <div className="space-y-2">
          {queue.map((entry, index) => {
            const Icon = STATE_ICON[entry.state] || FileText;
            return (
              <div key={`${entry.file.name}-${index}`} className="flex items-center gap-3 rounded-lg border border-line bg-panel2/40 px-3 py-2.5">
                <Icon className={`h-4 w-4 shrink-0 ${entry.state === 'done' ? 'text-emerald-700' : entry.state === 'error' ? 'text-red-700' : 'text-muted'} ${entry.state === 'uploading' ? 'animate-spin' : ''}`} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-slate-800" title={entry.file.name}>{entry.file.name}</p>
                  <p className="text-[11px] text-muted">{formatBytes(entry.file.size)}{entry.note ? ` · ${entry.note}` : ''}</p>
                </div>
                <button type="button" onClick={() => setQueue((current) => current.filter((_, i) => i !== index))} className="text-slate-500 hover:text-slate-700" aria-label="Remove from queue">
                  <X className="h-4 w-4" />
                </button>
              </div>
            );
          })}
          {progress > 0 && <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-accent transition-all" style={{ width: `${progress}%` }} /></div>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setQueue([])} className="btn-ghost text-xs">Clear</button>
            <button type="button" onClick={start} disabled={disabled || !queue.some((q) => q.state === 'ready')} className="btn-primary text-xs">
              Upload {queue.filter((q) => q.state === 'ready').length} file(s)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
