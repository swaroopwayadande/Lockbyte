import { LockKeyhole, Activity, FileLock2 } from 'lucide-react';
import Logo from '../../components/common/Logo';

export default function AuthLayout({ children, title, subtitle }) {
  return (
    <div className="flex min-h-screen bg-base">
      <div className="hidden w-[46%] flex-col justify-between border-r border-line bg-sidebar p-12 lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Logo size={28} className="text-accent" />
          </div>
          <div>
            <p className="text-base font-semibold text-slate-900">Lockbyte</p>
            <p className="text-xs text-muted">Share Freely. Protect Relentlessly.</p>
          </div>
        </div>
        <div className="max-w-md">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-slate-900">
            Your files. Your rules. <span className="text-accent">Full visibility.</span>
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted">
            Share documents with your team without losing control. Encryption at rest, granular access,
            and rule-based threat detection built into every workflow.
          </p>
          <div className="mt-10 space-y-4">
            {[
              [LockKeyhole, 'AES-256-GCM encryption', 'Unique key per file, authenticated in 1 MiB chunks.'],
              [FileLock2, 'Controlled sharing', 'Viewer/editor permissions and expiring, password-protected links.'],
              [Activity, 'Security monitoring', 'Rule-based alerts written to an append-only audit trail.'],
            ].map(([Icon, name, description]) => (
              <div key={name} className="flex gap-3">
                <div className="mt-0.5 rounded-lg border border-line bg-panel p-2 text-accent"><Icon className="h-4 w-4" /></div>
                <div>
                  <p className="text-sm font-medium text-slate-800">{name}</p>
                  <p className="mt-0.5 text-xs text-muted">{description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="text-[11px] text-slate-500">© {new Date().getFullYear()} Lockbyte. Security-focused by design.</p>
      </div>
      <div className="flex flex-1 items-center justify-center px-5 py-12">
        <div className="w-full max-w-[420px]">
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <Logo size={28} className="text-accent" />
            <span className="font-semibold text-slate-900">Lockbyte</span>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h2>
          <p className="mt-1 text-xs font-medium tracking-wide text-accent">Share Freely. Protect Relentlessly.</p>
          <p className="mt-1.5 text-sm text-muted">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
