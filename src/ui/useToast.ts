// useToast: show a toast from any screen inside ToastProvider (see toast.tsx).
//
//   const showToast = useToast()
//   showToast({ message: 'Saved to FF7', actionLabel: 'Undo', onAction: undo })

import { createContext, useContext } from 'react'

export interface ToastInput {
  message: string
  /** e.g. "Undo". The toast closes when it's tapped. */
  actionLabel?: string
  onAction?: () => void
}

export type ShowToast = (toast: ToastInput) => void

export const ToastContext = createContext<ShowToast | null>(null)

export function useToast(): ShowToast {
  const show = useContext(ToastContext)
  if (show === null) throw new Error('useToast must be used inside ToastProvider')
  return show
}
