import { SEVERITY_STYLE, ROLE_STYLE } from '../../utils/format';

export function Badge({ children, className = '', dot = false, color = 'slate' }) {
  const colors = {
    slate: 'border-slate-600/40 bg-slate-500/10 text-slate-300',
    green: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    red: 'border-red-500/30 bg-red-500/10 text-red-300',
    amber: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    sky: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
    violet: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  };
  return (
    <span className={`badge border ${colors[color]} ${className}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function SeverityBadge({ severity }) {
  return <span className={`badge border ${SEVERITY_STYLE[severity] || SEVERITY_STYLE.INFO}`}>{severity || 'INFO'}</span>;
}

export function RoleBadge({ role }) {
  return <span className={`badge border ${ROLE_STYLE[role] || ROLE_STYLE.EMPLOYEE}`}>{role}</span>;
}

export function StatusBadge({ status }) {
  const normalized = String(status || '').toUpperCase();
  const color = ['CLEAN', 'ACTIVE', 'RESOLVED', 'SUCCESS', 'ONLINE'].includes(normalized)
    ? 'green'
    : ['INFECTED', 'FAILED', 'CRITICAL', 'SUSPENDED', 'REVOKED'].includes(normalized)
      ? 'red'
      : ['PENDING', 'OPEN', 'QUARANTINED', 'INVESTIGATING'].includes(normalized)
        ? 'amber'
        : 'slate';
  return <Badge color={color} dot>{status}</Badge>;
}
