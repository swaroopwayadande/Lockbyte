import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FolderClosed, Plus, UploadCloud, RefreshCw, FolderPlus, Star } from 'lucide-react';
import FileTable from '../components/files/FileTable';
import UploadZone from '../components/files/UploadZone';
import FileDetailsModal from '../components/files/FileDetailsModal';
import Modal from '../components/common/Modal';
import Button from '../components/common/Button';
import { Field, Input, SearchInput } from '../components/common/Fields';
import { ErrorState, EmptyState } from '../components/common/Feedback';
import Pagination from '../components/common/Pagination';
import { useResource } from '../hooks/useResource';
import { fileService } from '../services/fileService';
import { errorMessage } from '../services/api';
import { useUI } from '../context/UIContext';
import { useAuth } from '../context/AuthContext';

export default function FilesPage({ mode = 'owned', title = 'My Files', description = 'Upload, organize and control access to your files.' }) {
  const [params, setParams] = useSearchParams();
  const { toast, confirm } = useUI();
  const { isManager } = useAuth();
  const [search, setSearch] = useState(params.get('search') || '');
  const [page, setPage] = useState(1);
  const [folder, setFolder] = useState(params.get('folderId') || 'root');
  const [openUpload, setOpenUpload] = useState(params.get('upload') === '1');
  const [openFolder, setOpenFolder] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [selected, setSelected] = useState(null);
  const [selectedTab, setSelectedTab] = useState('details');
  const [renaming, setRenaming] = useState(null);
  const [renameValue, setRenameValue] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setParams(search ? { search } : {}, { replace: true });
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, setParams]);

  const query = useMemo(() => ({
    page,
    limit: 20,
    scope: mode,
    ...(search ? { search } : {}),
    ...(folder && folder !== 'root' ? { folderId: folder } : {}),
  }), [page, mode, search, folder]);

  const files = useResource(() => fileService.list(query), [query]);
  const folders = useResource(() => fileService.folders(), []);

  async function doUpload(filesToUpload, onProgress) {
    const result = await fileService.upload(filesToUpload, folder === 'root' ? null : folder, onProgress);
    files.reload();
    const rejected = result.results?.filter((r) => r.rejected) || [];
    if (result.warning) toast.warning('Development mode', result.warning);
    if (rejected.length) toast.error('Some files were rejected', rejected.map((r) => `${r.name}: ${r.reason}`).join(' · '));
    const uploaded = result.results?.filter((r) => r.file)?.length || 0;
    if (uploaded) toast.success(`${uploaded} file${uploaded === 1 ? '' : 's'} uploaded`);
    return result;
  }

  async function downloadFile(file) {
    const url = `${import.meta.env.VITE_API_URL || 'http://localhost:5000/api'}/files/${file._id}/download`;
    const link = document.createElement('a');
    link.href = url;
    link.download = file.originalName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function deleteFile(file) {
    const ok = await confirm({
      title: 'Delete this file?',
      message: `"${file.originalName}" will be removed and its share links revoked. This cannot be undone from your workspace.`,
      destructive: true,
      confirmLabel: 'Delete file',
    });
    if (!ok) return;
    try {
      await fileService.remove(file._id);
      toast.success('File deleted');
      files.reload();
    } catch (error) {
      toast.error('Delete failed', errorMessage(error));
    }
  }

  async function star(file) {
    try {
      await fileService.update(file._id, { isStarred: !file.isStarred });
      files.reload();
    } catch (error) {
      toast.error('Could not update file', errorMessage(error));
    }
  }

  async function createFolder() {
    if (!folderName.trim()) return;
    try {
      await fileService.createFolder({ name: folderName.trim(), parentId: folder === 'root' ? null : folder });
      toast.success('Folder created');
      setFolderName('');
      setOpenFolder(false);
      folders.reload();
    } catch (error) {
      toast.error('Could not create folder', errorMessage(error));
    }
  }

  async function saveRename() {
    if (!renaming || !renameValue.trim()) return;
    try {
      await fileService.update(renaming._id, { originalName: renameValue.trim() });
      toast.success('File renamed');
      setRenaming(null);
      files.reload();
    } catch (error) {
      toast.error('Rename failed', errorMessage(error));
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">{title}</h1>
          <p className="mt-1 text-sm text-muted">{description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => files.reload()}><RefreshCw className="h-4 w-4" /> Refresh</Button>
          {mode !== 'shared' && (
            <>
              <Button onClick={() => setOpenFolder(true)}><FolderPlus className="h-4 w-4" /> New folder</Button>
              <Button variant="primary" onClick={() => setOpenUpload(true)}><UploadCloud className="h-4 w-4" /> Upload</Button>
            </>
          )}
        </div>
      </div>

      {mode === 'owned' && folders.data?.folders?.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setFolder('root')} className={`badge border ${folder === 'root' ? 'border-accent/40 bg-accent/10 text-sky-300' : 'border-line text-muted hover:text-slate-200'}`}><FolderClosed className="h-3.5 w-3.5" /> Root</button>
          {folders.data.folders.map((item) => (
            <button key={item._id} type="button" onClick={() => setFolder(item._id)} className={`badge border ${folder === item._id ? 'border-accent/40 bg-accent/10 text-sky-300' : 'border-line text-muted hover:text-slate-200'}`}>
              <FolderClosed className="h-3.5 w-3.5" /> {item.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search files by name…" className="min-w-[220px] flex-1" />
        {mode === 'owned' && (
          <div className="flex items-center gap-2 rounded-lg border border-line bg-panel2/40 px-3 text-xs text-muted">
            <Star className="h-3.5 w-3.5 text-amber-300" /> {files.data?.files?.filter((f) => f.isStarred).length || 0} starred on this page
          </div>
        )}
      </div>

      <div className="card overflow-hidden">
        {files.error ? <ErrorState message={files.error} onRetry={files.reload} /> : (
          <>
            <FileTable
              files={files.data?.files || []}
              loading={files.loading}
              onOpen={(file) => { setSelectedTab('details'); setSelected(file); }}
              onDownload={downloadFile}
              onDelete={isManager ? deleteFile : undefined}
              onShare={isManager ? (file) => { setSelectedTab('sharing'); setSelected(file); } : undefined}
              onLink={isManager ? (file) => { setSelectedTab('links'); setSelected(file); } : undefined}
              onStar={star}
              onRename={isManager ? (file) => { setRenaming(file); setRenameValue(file.originalName); } : undefined}
              emptyMessage={mode === 'shared' ? 'Files shared with you will appear here.' : 'Upload your first file to get started.'}
            />
            <Pagination page={page} pages={files.data?.pages || 1} total={files.data?.total || 0} onChange={setPage} />
          </>
        )}
      </div>

      <Modal open={openUpload} onClose={() => { setOpenUpload(false); params.delete('upload'); setParams(params, { replace: true }); }} title="Upload files" subtitle="Files are validated, quarantined, scanned and encrypted before becoming available." size="md">
        <UploadZone onUpload={doUpload} />
      </Modal>

      <Modal open={openFolder} onClose={() => setOpenFolder(false)} title="New folder" size="sm" footer={<><Button onClick={() => setOpenFolder(false)}>Cancel</Button><Button variant="primary" onClick={createFolder}>Create</Button></>}>
        <Field label="Folder name"><Input autoFocus value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="e.g. Contracts" /></Field>
      </Modal>

      <Modal open={Boolean(renaming)} onClose={() => setRenaming(null)} title="Rename file" size="sm" footer={<><Button onClick={() => setRenaming(null)}>Cancel</Button><Button variant="primary" onClick={saveRename}>Save</Button></>}>
        <Field label="File name"><Input autoFocus value={renameValue} onChange={(e) => setRenameValue(e.target.value)} /></Field>
      </Modal>

      {selected && <FileDetailsModal file={selected} initialTab={selectedTab} open onClose={() => setSelected(null)} onChanged={files.reload} />}
    </div>
  );
}
