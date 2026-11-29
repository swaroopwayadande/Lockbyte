import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, FolderClosed, UsersRound, Link2, ShieldCheck, ScrollText,
  Bell, Settings, ChevronRight, LogOut, PanelLeftClose, ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { initials } from '../../utils/format';
import Logo from '../common/Logo';

const NAV = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/app/files', label: 'My Files', icon: FolderClosed },
  { to: '/app/shared', label: 'Shared With Me', icon: UsersRound },
  { to: '/app/links', label: 'Shared Links', icon: Link2 },
  { to: '/app/team', label: 'Team Members', icon: UsersRound, manager: true },
  { to: '/app/security', label: 'Security Center', icon: ShieldCheck, manager: true },
  { to: '/app/activity', label: 'Activity Logs', icon: ScrollText, manager: true },
  { to: '/app/notifications', label: 'Notifications', icon: Bell },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

function NavItem({ item, onNavigate }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) => `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${
        isActive ? 'bg-accent/10 text-accent' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" />
      <span className="truncate">{item.label}</span>
      <ChevronRight className="ml-auto h-3.5 w-3.5 opacity-0 transition group-hover:opacity-40" />
    </NavLink>
  );
}

export default function Sidebar({ open, onClose }) {
  const { user, organization, isManager, isAdmin, logout } = useAuth();

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden" onClick={onClose} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[264px] flex-col border-r border-line bg-sidebar transition-transform duration-200 lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-16 items-center gap-3 border-b border-line px-5">
          <Logo
            size={34}
            className="text-accent"
            withWordmark
            subtitle="Share Freely. Protect Relentlessly."
          />
          <button onClick={onClose} aria-label="Close menu" className="ml-auto text-muted lg:hidden">
            <PanelLeftClose className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[.14em] text-slate-500">Workspace</p>
          {NAV.filter((item) => !item.manager || isManager).map((item) => (
            <NavItem key={item.to} item={item} onNavigate={onClose} />
          ))}
          {isAdmin && (
            <>
              <p className="px-3 pb-2 pt-5 text-[10px] font-semibold uppercase tracking-[.14em] text-slate-500">Administration</p>
              <NavItem item={{ to: '/app/admin', label: 'Admin Overview', icon: LayoutDashboard, end: true }} onNavigate={onClose} />
              <NavItem item={{ to: '/app/admin/users', label: 'Manage Users', icon: UsersRound }} onNavigate={onClose} />
              <NavItem item={{ to: '/app/admin/files', label: 'File Monitor', icon: FolderClosed }} onNavigate={onClose} />
              <NavItem item={{ to: '/app/admin/security', label: 'Incidents', icon: ShieldAlert }} onNavigate={onClose} />
            </>
          )}
        </nav>

        <div className="border-t border-line p-3">
          <div className="mb-2 flex items-center gap-3 rounded-lg px-2 py-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-900">
              {initials(user?.name)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-slate-800">{user?.name}</p>
              <p className="truncate text-[11px] text-muted">{organization?.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 transition hover:bg-red-500/10 hover:text-red-700"
          >
            <LogOut className="h-[18px] w-[18px]" /> Sign out
          </button>
        </div>
      </aside>
    </>
  );
}
