import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Trash2, X } from 'lucide-react';

export interface ConfirmDialogOptions {
  title?: string;
  subtitle?: string;
  message: string;
  highlight?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
}

type ConfirmFn = (options: ConfirmDialogOptions) => Promise<boolean>;

const ConfirmDialogContext = createContext<ConfirmFn | null>(null);

export const ConfirmDialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [dialog, setDialog] = useState<ConfirmDialogOptions | null>(null);
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);

  const settle = useCallback((confirmed: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    if (resolve) resolve(confirmed);
  }, []);

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      if (resolverRef.current) {
        resolverRef.current(false);
      }
      resolverRef.current = resolve;
      setDialog(options);
    });
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        settle(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dialog, settle]);

  useEffect(() => {
    return () => {
      if (resolverRef.current) {
        resolverRef.current(false);
        resolverRef.current = null;
      }
    };
  }, []);

  const variant = dialog?.variant || 'danger';
  const title =
    dialog?.title || (variant === 'danger' ? 'Confirmar exclusão' : 'Confirmar ação');
  const subtitle =
    dialog?.subtitle ??
    (variant === 'danger'
      ? 'Esta remoção é permanente e não pode ser desfeita.'
      : undefined);
  const confirmLabel =
    dialog?.confirmLabel || (variant === 'danger' ? 'Excluir definitivamente' : 'Confirmar');
  const cancelLabel = dialog?.cancelLabel || 'Cancelar';

  const iconTileClasses =
    variant === 'danger'
      ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
      : variant === 'warning'
      ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
      : 'bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] border-[var(--nx-volt-border)]';

  const ConfirmIcon =
    variant === 'danger'
      ? Trash2
      : variant === 'warning'
      ? AlertTriangle
      : CheckCircle2;

  return (
    <ConfirmDialogContext.Provider value={confirm}>
      {children}

      {dialog &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="nx-modal-backdrop !z-[10050] !p-0 sm:!p-5"
            onClick={(e) => {
              if (e.target === e.currentTarget) settle(false);
            }}
          >
            <div
              className="nx-spotlight-card w-full sm:max-w-md px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 rounded-t-[28px] sm:rounded-2xl shadow-2xl animate-fade-up"
              role="dialog"
              aria-modal="true"
              aria-labelledby="neo-confirm-title"
              data-testid="neo-confirm-dialog"
            >
              {/* Alça visual mobile */}
              <div className="sm:hidden w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)] mx-auto mb-3.5" />

              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`nx-icon-tile nx-icon-tile--sm shrink-0 ${iconTileClasses}`}>
                    <ConfirmIcon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="neo-confirm-title"
                      className="text-base font-bold text-[var(--nx-text)]"
                    >
                      {title}
                    </h2>
                    {subtitle && (
                      <p className="text-[11px] text-[var(--nx-muted)] mt-0.5">{subtitle}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => settle(false)}
                  className="p-1.5 rounded-full text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors shrink-0"
                  aria-label="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs sm:text-[13px] text-[var(--nx-muted)] leading-relaxed mb-6 space-y-2">
                <p>{dialog.message}</p>
                {dialog.highlight && (
                  <div className="px-3 py-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] break-words">
                    {dialog.highlight}
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => settle(false)}
                  data-testid="neo-confirm-cancel"
                  className="h-11 sm:h-10 px-4 rounded-full text-xs font-medium text-[var(--nx-text)] border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] transition-colors w-full sm:w-auto"
                >
                  {cancelLabel}
                </button>
                <button
                  type="button"
                  onClick={() => settle(true)}
                  data-testid="neo-confirm-accept"
                  className={
                    variant === 'danger'
                      ? 'h-11 sm:h-10 inline-flex items-center justify-center gap-1.5 px-5 rounded-full text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors w-full sm:w-auto'
                      : variant === 'warning'
                      ? 'h-11 sm:h-10 inline-flex items-center justify-center gap-1.5 px-5 rounded-full text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-black transition-colors w-full sm:w-auto'
                      : 'nx-btn-primary h-11 sm:h-10 px-5 text-xs w-full sm:w-auto justify-center'
                  }
                >
                  <ConfirmIcon className="w-3.5 h-3.5" />
                  <span>{confirmLabel}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </ConfirmDialogContext.Provider>
  );
};

export function useConfirmDialog(): ConfirmFn {
  const ctx = useContext(ConfirmDialogContext);
  if (!ctx) {
    throw new Error('useConfirmDialog must be used inside ConfirmDialogProvider');
  }
  return ctx;
}
