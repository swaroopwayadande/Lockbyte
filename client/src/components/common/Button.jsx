import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-accent text-white shadow-soft hover:brightness-110 active:brightness-95',
  secondary: 'border border-line bg-panel2 text-slate-800 hover:bg-slate-100',
  danger: 'bg-red-500/15 text-red-700 hover:bg-red-500/25',
  ghost: 'text-muted hover:bg-slate-100 hover:text-slate-900',
};

export default function Button({
  children, variant = 'secondary', size = 'md', loading = false, className = '', disabled, ...rest
}) {
  const sizes = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : size === 'lg' ? 'px-5 py-3 text-sm' : 'px-3.5 py-2 text-sm';
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${sizes} ${VARIANTS[variant] || VARIANTS.secondary} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}
