// Tells a hold from a tap on one button.
//
//   <button {...useLongPress({ onTap, onHold })}>
//
// iOS web apps have no built-in long press, so this is a timer: pointer down
// starts it, and letting go, sliding away or a scroll taking over cancels it.
// If it runs out, that's a hold. The browser still sends a click when the
// finger lifts, so the click right after a hold is swallowed; without that,
// holding Start would start a session and then tap the End button that has
// just taken its place.

import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react'

export const LONG_PRESS_MS = 500
/** How far a finger may wobble, in px, before it counts as sliding away. */
const MOVE_TOLERANCE_PX = 10

interface Options {
  onTap: () => void
  /** Leave out when holding does nothing: every press is then a tap. */
  onHold?: () => void
}

export function useLongPress({ onTap, onHold }: Options) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const downAt = useRef({ x: 0, y: 0 })
  const held = useRef(false)
  const cancel = () => clearTimeout(timer.current)
  useEffect(() => () => clearTimeout(timer.current), [])

  return {
    onPointerDown(e: PointerEvent) {
      cancel()
      held.current = false
      if (onHold === undefined || e.button !== 0) return
      downAt.current = { x: e.clientX, y: e.clientY }
      timer.current = setTimeout(() => {
        held.current = true
        onHold()
      }, LONG_PRESS_MS)
    },
    onPointerMove(e: PointerEvent) {
      if (Math.hypot(e.clientX - downAt.current.x, e.clientY - downAt.current.y) > MOVE_TOLERANCE_PX) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    // Some browsers open a menu on a hold.
    onContextMenu(e: MouseEvent) {
      if (onHold !== undefined || held.current) e.preventDefault()
    },
    onClick() {
      if (held.current) held.current = false
      else onTap()
    },
  }
}
