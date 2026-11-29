import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-accent text-slate-950 hover:bg-sky-300',
  secondary: 'border border-line bg-panel2 text-slate-200 hover:bg-slate-700/40',
  danger: 'bg-red-500/15 text-red-300 hover:bg-red-500/25',
  ghost: 'text-muted hover:bg-white/5 hover:text-slate-100',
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
