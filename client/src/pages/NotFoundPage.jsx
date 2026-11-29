import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-base px-5 text-center">
      <Compass className="h-10 w-10 text-muted" />
      <h1 className="text-2xl font-semibold text-slate-900">Page not found</h1>
      <p className="max-w-sm text-sm text-muted">The page you are looking for does not exist or you no longer have access to it.</p>
      <Link to="/app" className="btn-primary">Go to workspace</Link>
    </div>
  );
}
