/*
 * Lockbyte mark: a shield enclosing a minimal digital padlock.
 * The SVG uses currentColor so it adapts to both dark and light contexts.
 */
export default function Logo({ size = 32, className = '', withWordmark = false, subtitle }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
        role="presentation"
      >
        <path
          d="M32 5 54 13v17c0 13-8.8 22.8-22 29C18.8 52.8 10 43 10 30V13L32 5Z"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <rect x="22.5" y="30.5" width="19" height="15" rx="3" stroke="currentColor" strokeWidth="3.5" />
        <path
          d="M27.5 30.5v-4.5a4.5 4.5 0 0 1 9 0v4.5"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <circle cx="32" cy="37.5" r="2" fill="currentColor" />
        <path d="M32 40v2.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      {withWordmark && (
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-slate-100">Lockbyte</p>
          {subtitle && <p className="truncate text-[11px] text-muted">{subtitle}</p>}
        </div>
      )}
    </div>
  );
}
