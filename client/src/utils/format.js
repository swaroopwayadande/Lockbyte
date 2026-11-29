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
  CRITICAL: 'border-red-200 bg-red-50 text-red-700',
  HIGH: 'border-orange-200 bg-orange-50 text-orange-700',
  MEDIUM: 'border-amber-200 bg-amber-50 text-amber-700',
  LOW: 'border-sky-200 bg-sky-50 text-sky-700',
  INFO: 'border-slate-200 bg-slate-100 text-slate-700',
};

export const ROLE_STYLE = {
  ADMIN: 'border-violet-200 bg-violet-50 text-violet-700',
  MANAGER: 'border-sky-200 bg-sky-50 text-sky-700',
  EMPLOYEE: 'border-slate-200 bg-slate-100 text-slate-700',
};

export function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
}

export function fileIconColor(extension = '') {
  const map = {
    pdf: 'text-red-600', png: 'text-emerald-600', jpg: 'text-emerald-600', jpeg: 'text-emerald-600',
    gif: 'text-emerald-600', webp: 'text-emerald-600', doc: 'text-blue-600', docx: 'text-blue-600',
    xls: 'text-green-600', xlsx: 'text-green-600', ppt: 'text-orange-600', pptx: 'text-orange-600',
    zip: 'text-amber-600', json: 'text-yellow-700', csv: 'text-teal-600', txt: 'text-slate-600',
  };
  return map[extension] || 'text-slate-600';
}
