import { useEffect, useRef, type ReactNode } from 'react'
import './Sheet.css'

type Props = { label: string; children: ReactNode }

// A pop-up card over a dimmed screen: the session questions (SessionWatch) and
// the import check (Settings). Whoever shows it puts `inert` on the screen below.
export function Sheet({ label, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  // Takes focus from the screen below, which also puts the iPhone keyboard away.
  useEffect(() => ref.current?.focus(), [])
  return (
    <div className="sheet-backdrop">
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={ref}>
        {children}
      </div>
    </div>
  )
}
