import { X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { IconButton } from './IconButton';
import styles from './Toast.module.css';

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

export interface ToastOptions {
  title: string;
  message?: string;
  tone?: ToastTone;
  /** Durée d'affichage en ms ; `null` = jusqu'à fermeture manuelle. */
  duration?: number | null;
  /** Action proposée dans la notification (ex. « Voir l'offre PRO ») ; la ferme une fois choisie. */
  action?: { label: string; onClick: () => void };
}

interface ToastEntry extends ToastOptions {
  id: number;
}

interface ToastApi {
  show: (options: ToastOptions) => number;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const DEFAULT_DURATION = 5000;
const MAX_VISIBLE = 4;

export interface ToastProviderProps {
  /** Nom accessible de la zone de notifications. */
  regionLabel: string;
  /** Nom accessible du bouton de fermeture. */
  dismissLabel: string;
  children: ReactNode;
}

export function ToastProvider({ regionLabel, dismissLabel, children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (options: ToastOptions) => {
      const id = nextId.current++;
      setToasts((current) => [...current, { ...options, id }].slice(-MAX_VISIBLE));
      const duration = options.duration === undefined ? DEFAULT_DURATION : options.duration;
      if (duration !== null)
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), duration),
        );
      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext value={api}>
      {children}
      <ol className={styles.region} aria-label={regionLabel} aria-live="polite">
        {toasts.map((toast) => (
          <li
            key={toast.id}
            className={`${styles.toast} ${styles[toast.tone ?? 'info']}`}
            role={toast.tone === 'danger' ? 'alert' : 'status'}
          >
            <div className={styles.content}>
              <span className={styles.title}>{toast.title}</span>
              {toast.message ? <span className={styles.message}>{toast.message}</span> : null}
              {toast.action ? (
                <button
                  type="button"
                  className={styles.action}
                  onClick={() => {
                    toast.action?.onClick();
                    dismiss(toast.id);
                  }}
                >
                  {toast.action.label}
                </button>
              ) : null}
            </div>
            <IconButton
              size="sm"
              label={dismissLabel}
              icon={<X size={16} strokeWidth={1.75} />}
              onClick={() => dismiss(toast.id)}
            />
          </li>
        ))}
      </ol>
    </ToastContext>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast doit être utilisé dans un ToastProvider');
  return api;
}
