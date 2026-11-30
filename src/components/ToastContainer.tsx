import { AnimatePresence, motion } from 'motion/react';
import { Bell, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import type { ToastItem } from '../types/racing';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="pointer-events-none fixed top-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const isWarning = toast.variant === 'warning';
          const isSuccess = toast.variant === 'success';
          const borderAccent = isWarning
            ? 'border-t-2 border-t-[#FF6A00]'
            : 'border-t-2 border-t-[#9EE600]';

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, x: 24, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className={`pointer-events-auto flex items-start justify-between gap-3 rounded-lg border border-white/15 ${borderAccent} bg-[#0E0F13]/95 p-4 shadow-xl backdrop-blur-md`}
            >
              <div className="flex items-start gap-3 min-w-0">
                {isWarning ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 text-[#FF6A00] shrink-0" />
                ) : isSuccess ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 text-[#9EE600] shrink-0" />
                ) : (
                  <Bell className="mt-0.5 h-4 w-4 text-[#9EE600] shrink-0" />
                )}

                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white">{toast.title}</div>
                  {toast.description && (
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
                      {toast.description}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Fermer la notification"
                className="rounded p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
