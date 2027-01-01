import { useEffect, useRef, type ReactNode } from 'react'
import './Sheet.css'

type Props = {
  label: string
  /** For a pop-up I can leave without answering: a tap beside the card, or Escape. */
  onClose?: () => void
  children: ReactNode
}

// A pop-up card over a dimmed screen: the session questions (SessionWatch) and
// the import check (Settings), and where to move a game (its page). Whoever shows it puts `inert` on the screen below.
export function Sheet({ label, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  // Takes focus from the screen below, which also puts the iPhone keyboard away.
  useEffect(() => ref.current?.focus(), [])
  return (
    <div
      className="sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose?.()
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={ref}>
        {children}
      </div>
    </div>
  )
}
