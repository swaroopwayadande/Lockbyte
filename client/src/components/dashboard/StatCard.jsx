import { ArrowUpRight } from 'lucide-react';

export default function StatCard({ icon: Icon, label, value, hint, tone = 'accent', onClick }) {
  const tones = {
    accent: 'text-accent bg-accent/10 border-accent/20',
    green: 'text-emerald-700 bg-emerald-500/10 border-emerald-500/20',
    red: 'text-red-700 bg-red-500/10 border-red-500/20',
    amber: 'text-amber-700 bg-amber-500/10 border-amber-500/20',
    violet: 'text-violet-700 bg-violet-500/10 border-violet-500/20',
  };
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`card flex w-full items-start gap-4 p-5 text-left ${onClick ? 'transition hover:border-accent/40' : ''}`}
    >
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${tones[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-muted">{label}</p>
        <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{value ?? '—'}</p>
        {hint && <p className="mt-1 truncate text-[11px] text-slate-500">{hint}</p>}
      </div>
      {onClick && <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-500" />}
    </Wrapper>
  );
}
