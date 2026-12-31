import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { dragTo, dropAt, edgeScrollSpeed, type LibraryRow as Row, type Slot } from '../../logic'
import { LibraryRow } from './LibraryRow'

type Props = {
  labelledBy: string
  rows: Row[]
  onOpen: (row: Row) => void
  onHold: (row: Row) => void
  /** Saves the row's new place (0 = first). Rejects when that failed; the row then goes back. */
  onPlace: (row: Row, to: number, from: number) => Promise<void>
}

interface Drag {
  /** The order the offsets were made for. */
  order: string
  from: number
  to: number
  offsets: number[]
  /** False once let go: the rows wait in their new places for the saved order to arrive. */
  held: boolean
}

/** What a drag was measured with, in page coordinates, so scrolling doesn't change it. */
interface Gesture {
  pointerId: number
  slots: Slot[]
  startY: number
  /** The finger on the screen. The page can scroll under it, so this alone isn't the distance. */
  screenY: number
  frame: number
}

// The Up next group when it can be reordered (P4a.3). Each row gets a handle.
//
// A row already has a tap (menu), a hold (pin) and a swipe (scroll), so dragging
// has its own spot. The handle has `touch-action: none`, which tells the iPhone
// not to scroll from there; the finger is then followed with pointer events,
// because the browser's own drag and drop doesn't exist on an iPhone.
//
// The rows keep their order in the page during the drag and are only drawn
// elsewhere. The order changes when the save comes back from the database.
export function QueueList({ labelledBy, rows, onOpen, onHold, onPlace }: Props) {
  const list = useRef<HTMLUListElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const order = rows.map((r) => r.id).join()
  // The saved order arrived (or the queue changed some other way): the offsets no longer fit.
  if (drag !== null && drag.order !== order) setDrag(null)

  useEffect(
    () => () => {
      if (gesture.current) cancelAnimationFrame(gesture.current.frame)
    },
    [],
  )

  function follow(from: number) {
    const g = gesture.current!
    const { to, offsets } = dragTo(g.slots, from, g.screenY + window.scrollY - g.startY)
    setDrag({ order, from, to, offsets, held: true })
  }

  /** Scrolls the page while the finger is near the top or bottom edge. Runs every frame of a drag. */
  function scrollAtEdge(from: number, before: number) {
    const g = gesture.current!
    g.frame = requestAnimationFrame((now) => {
      const last = g.slots[g.slots.length - 1]
      // The iPhone's status bar covers the top of the page (see .shell), the tab bar the bottom.
      const top = parseFloat(getComputedStyle(list.current!.closest('.shell')!).paddingTop) || 0
      const bottom = document.querySelector('.shell-bottom')?.getBoundingClientRect().top ?? window.innerHeight
      const speed = edgeScrollSpeed(
        g.screenY,
        { top, bottom },
        { top: g.slots[0].top - window.scrollY, bottom: last.top + last.height - window.scrollY },
      )
      if (speed !== 0) {
        window.scrollBy(0, (speed * Math.min(now - before, 50)) / 1000)
        follow(from)
      }
      scrollAtEdge(from, now)
    })
  }

  /** Ends the gesture. Returns false when there was none, e.g. a second finger. */
  function release(pointerId?: number): boolean {
    const g = gesture.current
    if (g === null || (pointerId !== undefined && g.pointerId !== pointerId)) return false
    cancelAnimationFrame(g.frame)
    gesture.current = null
    return true
  }

  /** The iPhone took the touch away (a call, switching apps): nothing is saved. */
  function abandon(pointerId?: number) {
    if (release(pointerId)) setDrag(null)
  }

  async function place(from: number, to: number) {
    try {
      await onPlace(rows[from], to, from)
    } catch {
      setDrag(null)
    }
  }

  const handleProps = (index: number) => ({
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      if (e.button !== 0 || gesture.current !== null || drag !== null) return
      e.currentTarget.setPointerCapture(e.pointerId)
      const slots = Array.from(list.current!.children, (row) => {
        const { top, height } = row.getBoundingClientRect()
        return { top: top + window.scrollY, height }
      })
      gesture.current = {
        pointerId: e.pointerId, slots, startY: e.clientY + window.scrollY, screenY: e.clientY, frame: 0,
      }
      follow(index)
      scrollAtEdge(index, performance.now())
    },
    onPointerMove(e: PointerEvent) {
      if (gesture.current?.pointerId !== e.pointerId) return
      gesture.current.screenY = e.clientY
      follow(index)
    },
    onPointerUp(e: PointerEvent) {
      const g = gesture.current
      if (!release(e.pointerId)) return
      const { to } = dragTo(g!.slots, index, e.clientY + window.scrollY - g!.startY)
      if (to === index) {
        setDrag(null)
        return
      }
      setDrag({ order, from: index, to, offsets: dropAt(g!.slots, index, to), held: false })
      void place(index, to)
    },
    onPointerCancel: (e: PointerEvent) => abandon(e.pointerId),
    // iOS 27 can drop a touch without a pointer event. The touch events still
    // come, after pointerup, so here there's only something left if that happened.
    onTouchEnd: () => abandon(),
    onTouchCancel: () => abandon(),
    onKeyDown(e: KeyboardEvent) {
      const to = e.key === 'ArrowUp' ? index - 1 : e.key === 'ArrowDown' ? index + 1 : -1
      if (to < 0 || to >= rows.length || drag !== null) return
      e.preventDefault()
      void place(index, to)
    },
  })

  return (
    <ul className="library-list" ref={list} aria-labelledby={labelledBy} data-dragging={drag !== null || undefined}>
      {rows.map((row, i) => (
        <li
          key={row.id}
          className="queue-item"
          data-dragged={(drag?.held && drag.from === i) || undefined}
          style={drag === null ? undefined : { transform: `translateY(${drag.offsets[i]}px)` }}
        >
          <LibraryRow row={row} onOpen={() => onOpen(row)} onHold={() => onHold(row)} />
          <button type="button" className="queue-handle" aria-label={`Reorder ${row.title}`} {...handleProps(i)}>
            <GripIcon />
          </button>
        </li>
      ))}
    </ul>
  )
}

function GripIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  )
}
