import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, Menu, Search, Settings, LogOut, Building2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { initials, timeAgo } from '../../utils/format';
import Logo from '../common/Logo';

export default function Topbar({ onMenu }) {
  const navigate = useNavigate();
  const { user, organization, workspaces, switchWorkspace, logout } = useAuth();
  const { items, unread, markAllRead, markRead } = useNotifications();
  const [search, setSearch] = useState('');
  const [openPanel, setOpenPanel] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => {
    const handler = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpenPanel(null);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const submitSearch = (event) => {
    event.preventDefault();
    navigate(`/app/files?search=${encodeURIComponent(search)}`);
  };

  return (
    <header ref={rootRef} className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-base/90 px-4 backdrop-blur-xl sm:px-6">
      <button onClick={onMenu} aria-label="Open menu" className="rounded-lg p-2 text-muted hover:bg-slate-100 lg:hidden">
        <Menu className="h-5 w-5" />
      </button>
      <Logo size={26} className="text-accent" />

      <form onSubmit={submitSearch} className="relative hidden max-w-md flex-1 sm:block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search your files…"
          aria-label="Global file search"
          className="w-full rounded-lg border border-line bg-panel/70 py-2 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-500 outline-none focus:border-accent/50"
        />
      </form>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
        <div className="relative hidden md:block">
          <button
            type="button"
            onClick={() => setOpenPanel(openPanel === 'workspace' ? null : 'workspace')}
            className="flex items-center gap-2 rounded-lg border border-line bg-panel/60 px-3 py-1.5 text-slate-700 transition hover:border-accent/40"
          >
            <Building2 className="h-4 w-4 text-accent" />
            <span className="max-w-[160px] truncate text-xs">{organization?.name || 'Workspace'}</span>
            <ChevronDown className="h-3 w-3 text-muted" />
          </button>
          {openPanel === 'workspace' && (
            <div className="absolute right-0 top-11 z-30 w-64 overflow-hidden rounded-xl border border-line bg-panel py-1 shadow-xl">
              <p className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-muted">Switch workspace</p>
              {workspaces.length === 0 && <p className="px-3 py-2 text-xs text-muted">No other workspaces.</p>}
              {workspaces.map((workspace) => (
                <button
                  key={workspace.id}
                  type="button"
                  onClick={async () => {
                    if (workspace.active) { setOpenPanel(null); return; }
                    await switchWorkspace(workspace.id);
                    window.location.href = '/app';
                  }}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-100 ${workspace.active ? 'text-accent' : 'text-slate-700'}`}
                >
                  <span className="min-w-0 truncate">{workspace.name}</span>
                  <span className="ml-2 shrink-0 text-[10px] uppercase text-muted">{workspace.type === 'personal' ? 'Personal' : workspace.role}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenPanel(openPanel === 'notifications' ? null : 'notifications')}
            aria-label="Notifications"
            className="relative rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <Bell className="h-5 w-5" />
            {unread > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </button>
          {openPanel === 'notifications' && (
            <div className="absolute right-0 top-12 w-[min(92vw,380px)] overflow-hidden rounded-xl border border-line bg-panel shadow-2xl">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <p className="text-sm font-semibold text-slate-900">Notifications</p>
                <button onClick={markAllRead} className="text-xs text-accent hover:underline">Mark all read</button>
              </div>
              <div className="max-h-80 overflow-y-auto">
                {items.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-muted">No notifications yet.</p>
                ) : items.map((item) => (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => { markRead(item._id); setOpenPanel(null); }}
                    className={`flex w-full gap-3 border-b border-line/60 px-4 py-3 text-left transition hover:bg-slate-100 ${item.read ? '' : 'bg-accent/[.04]'}`}
                  >
                    <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${item.read ? 'bg-slate-600' : 'bg-accent'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-slate-800">{item.title}</span>
                      <span className="mt-0.5 block line-clamp-2 text-[11px] text-muted">{item.message}</span>
                      <span className="mt-1 block text-[10px] text-slate-500">{timeAgo(item.createdAt)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenPanel(openPanel === 'profile' ? null : 'profile')}
            aria-label="Account menu"
            className="flex items-center gap-2 rounded-lg p-1 pr-2 text-slate-700 transition hover:bg-slate-100"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-900">
              {initials(user?.name)}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-muted" />
          </button>
          {openPanel === 'profile' && (
            <div className="absolute right-0 top-12 w-56 overflow-hidden rounded-xl border border-line bg-panel py-1 shadow-2xl">
              <div className="border-b border-line px-4 py-3">
                <p className="truncate text-xs font-semibold text-slate-900">{user?.name}</p>
                <p className="truncate text-[11px] text-muted">{user?.email}</p>
                <p className="mt-1 text-[10px] uppercase tracking-wide text-accent">{user?.role}</p>
              </div>
              <button onClick={() => { navigate('/app/settings'); setOpenPanel(null); }} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-xs text-slate-700 hover:bg-slate-100">
                <Settings className="h-4 w-4" /> Settings
              </button>
              <button onClick={logout} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-xs text-red-700 hover:bg-red-500/10">
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
