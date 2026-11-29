import { AlertCircle, Inbox, Loader2 } from 'lucide-react';

export function Skeleton({ className = 'h-4 w-full' }) {
  return <div className={`skeleton ${className}`} />;
}

export function Spinner({ className = 'h-5 w-5' }) {
  return <Loader2 className={`animate-spin ${className}`} />;
}

export function EmptyState({ icon: Icon = Inbox, title = 'Nothing here yet', message, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 rounded-2xl border border-line bg-panel2 p-4 text-muted">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
      {message && <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">{message}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message = 'Something went wrong', onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <AlertCircle className="h-6 w-6 text-red-400" />
      <p className="mt-3 text-sm text-slate-200">{message}</p>
      {onRetry && <button onClick={onRetry} className="mt-4 text-xs font-medium text-accent hover:underline">Try again</button>}
    </div>
  );
}

export function TableSkeleton({ rows = 5, columns = 5 }) {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: rows }).map((_, row) => (
        <div key={row} className="flex gap-4">
          {Array.from({ length: columns }).map((__, col) => (
            <Skeleton key={col} className={`h-8 flex-1 ${col === 0 ? 'max-w-[220px]' : ''}`} />
          ))}
        </div>
      ))}
    </div>
  );
}
