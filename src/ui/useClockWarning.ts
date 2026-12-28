// "Save anyway" for a clock time that looks wrong (P2.20). The text comes from
// the clock rule (src/logic/clockRule.ts); this only remembers which clock time
// it has been shown for, so a different one gets its own warning.
//
//   const warning = useClockWarning(minutes, text)
//   if (warning.pending) { warning.show(); return }   // on Save
//   save({ clockConfirmed: warning.shown !== null })

import { useState } from 'react'

export function useClockWarning(minutes: number | null, text: string | null) {
  const [shownFor, setShownFor] = useState<number | null>(null)
  const shown = text !== null && minutes === shownFor ? text : null
  return {
    /** The warning on screen, or null. */
    shown,
    /** There is a warning that hasn't been shown yet. */
    pending: text !== null && shown === null,
    show: () => setShownFor(minutes),
  }
}
