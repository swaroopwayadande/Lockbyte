import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, XCircle } from 'lucide-react';
import Button from '../components/common/Button';
import Modal from '../components/common/Modal';

const UIContext = createContext(null);

const TOAST_STYLE = {
  success: { icon: CheckCircle2, cls: 'text-emerald-400 border-emerald-500/30' },
  error: { icon: XCircle, cls: 'text-red-400 border-red-500/30' },
  warning: { icon: AlertTriangle, cls: 'text-amber-400 border-amber-500/30' },
  info: { icon: Info, cls: 'text-sky-400 border-sky-500/30' },
};

export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmation, setConfirmation] = useState(null);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const push = useCallback((type, title, message) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((list) => [...list.slice(-4), { id, type, title, message }]);
    setTimeout(() => dismiss(id), 5000);
  }, [dismiss]);

  const toast = useMemo(() => ({
    success: (title, message) => push('success', title, message),
    error: (title, message) => push('error', title, message),
    warning: (title, message) => push('warning', title, message),
    info: (title, message) => push('info', title, message),
  }), [push]);

  const confirm = useCallback((options) => new Promise((resolve) => {
    setConfirmation({
      title: options.title || 'Are you sure?',
      message: options.message || 'This action cannot be undone.',
      confirmLabel: options.confirmLabel || 'Confirm',
      destructive: Boolean(options.destructive),
      onResolve: (answer) => {
        setConfirmation(null);
        resolve(answer);
      },
    });
  }), []);

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <UIContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-[min(92vw,380px)] flex-col gap-2">
        {toasts.map((item) => {
          const style = TOAST_STYLE[item.type] || TOAST_STYLE.info;
          const Icon = style.icon;
          return (
            <div key={item.id} className={`pointer-events-auto flex animate-slide-up items-start gap-3 rounded-xl border bg-panel2/95 p-3.5 shadow-card backdrop-blur ${style.cls}`} role="status">
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-100">{item.title}</p>
                {item.message && <p className="mt-0.5 break-words text-xs text-muted">{item.message}</p>}
              </div>
              <button aria-label="Dismiss notification" onClick={() => dismiss(item.id)} className="text-slate-500 hover:text-slate-200">
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
      <Modal
        open={Boolean(confirmation)}
        onClose={() => confirmation?.onResolve(false)}
        title={confirmation?.title}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => confirmation?.onResolve(false)}>Cancel</Button>
            <Button variant={confirmation?.destructive ? 'danger' : 'primary'} onClick={() => confirmation?.onResolve(true)}>
              {confirmation?.confirmLabel || 'Confirm'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">{confirmation?.message}</p>
      </Modal>
    </UIContext.Provider>
  );
}

export function useUI() {
  const context = useContext(UIContext);
  if (!context) throw new Error('useUI must be used within UIProvider');
  return context;
}
