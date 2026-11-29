export function formatBytes(bytes = 0, decimals = 1) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value.toFixed(index === 0 ? 0 : decimals)} ${units[index]}`;
}

export function formatDate(value, withTime = true) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

export function timeAgo(value) {
  if (!value) return '—';
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const units = [
    ['year', 31536000],
    ['month', 2592000],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [label, size] of units) {
    const amount = Math.floor(seconds / size);
    if (amount >= 1) return `${amount} ${label}${amount > 1 ? 's' : ''} ago`;
  }
  return 'just now';
}

export const SEVERITY_STYLE = {
  CRITICAL: 'border-red-500/30 bg-red-500/10 text-red-300',
  HIGH: 'border-orange-500/30 bg-orange-500/10 text-orange-300',
  MEDIUM: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  LOW: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  INFO: 'border-slate-500/30 bg-slate-500/10 text-slate-300',
};

export const ROLE_STYLE = {
  ADMIN: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  MANAGER: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  EMPLOYEE: 'border-slate-500/30 bg-slate-500/10 text-slate-300',
};

export function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
}

export function fileIconColor(extension = '') {
  const map = {
    pdf: 'text-red-400', png: 'text-emerald-400', jpg: 'text-emerald-400', jpeg: 'text-emerald-400',
    gif: 'text-emerald-400', webp: 'text-emerald-400', doc: 'text-blue-400', docx: 'text-blue-400',
    xls: 'text-green-400', xlsx: 'text-green-400', ppt: 'text-orange-400', pptx: 'text-orange-400',
    zip: 'text-amber-400', json: 'text-yellow-300', csv: 'text-teal-300', txt: 'text-slate-300',
  };
  return map[extension] || 'text-slate-300';
}
