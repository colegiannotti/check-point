// App-wide toast: one short message at the bottom of the screen, with an
// optional action button (Undo). It lives above the screens in App, so a
// toast shown by one screen stays up after navigating to another (the Log
// Entry screen saves, goes back to Home, and Home shows "Saved to [game]").
//
// One toast at a time: a new one replaces the old. It goes away after
// SAVE_TOAST_MS or when its action is tapped.

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { toastRemainingMs } from '../logic'
import { ToastContext, type ShowToast, type ToastInput } from './useToast'
import './toast.css'

interface ShownToast extends ToastInput {
  /** Bumped for each toast so a replacement restarts the timer. */
  key: number
  shownAtMs: number
}

let nextKey = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ShownToast | null>(null)

  const show = useCallback<ShowToast>((input) => {
    setToast({ ...input, key: nextKey++, shownAtMs: Date.now() })
  }, [])

  // Close when the time is up. Keyed on the toast, so a new one restarts it.
  useEffect(() => {
    if (toast === null) return
    const timer = setTimeout(() => setToast(null), toastRemainingMs(toast.shownAtMs, Date.now()))
    return () => clearTimeout(timer)
  }, [toast])

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toast !== null && (
          <div className="toast" key={toast.key}>
            <span className="toast-message">{toast.message}</span>
            {toast.actionLabel !== undefined && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  setToast(null)
                  toast.onAction?.()
                }}
              >
                {toast.actionLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}
