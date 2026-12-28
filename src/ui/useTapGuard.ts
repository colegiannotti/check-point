// Catches the second tap of an accidental double tap (P2.16). Start turns into
// End in the same spot, and End opens a screen with a button there, so a stray
// second tap would undo or answer something I haven't seen yet.
//
//   const guard = useTapGuard()          // guards the moment the screen appears
//   onClick={() => { if (!guard.isStray()) save() }}
//   guard.arm()                          // guard again after a button changed
//
// useTapGuard(false) guards only after arm(), for something that isn't a new screen.

import { useEffect, useMemo, useRef } from 'react'

const DOUBLE_TAP_MS = 400

export function useTapGuard(onAppear = true) {
  const readyAt = useRef(0)
  const guard = useMemo(
    () => ({
      arm: () => void (readyAt.current = performance.now() + DOUBLE_TAP_MS),
      isStray: () => performance.now() < readyAt.current,
    }),
    [],
  )
  useEffect(() => {
    if (onAppear) guard.arm()
  }, [guard, onAppear])
  return guard
}
