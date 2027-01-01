// "Save anyway" for a clock time that looks wrong (P2.20). The text comes from
// the clock rule (src/logic/clockRule.ts); this only remembers which clock time
// it has been shown for, so a different one gets its own warning. The weekly
// check-in has several, and passes them all as one text.
//
//   const warning = useClockWarning(minutes, text)
//   if (warning.pending) { warning.show(); return }   // on Save
//   save({ clockConfirmed: warning.shown !== null })

import { useState } from 'react'

export function useClockWarning(typed: number | string | null, text: string | null) {
  const [shownFor, setShownFor] = useState<number | string | null>(null)
  const shown = text !== null && typed === shownFor ? text : null
  return {
    /** The warning on screen, or null. */
    shown,
    /** There is a warning that hasn't been shown yet. */
    pending: text !== null && shown === null,
    show: () => setShownFor(typed),
  }
}
