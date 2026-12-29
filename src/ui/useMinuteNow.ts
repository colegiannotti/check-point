// The current time, moved on each time another whole minute since `since` is up.
//
//   const now = useMinuteNow(session.startedAt)
//
// Timed from `since` rather than from when the screen opened, so "42m" changes
// to "43m" on the minute instead of up to a minute late. iOS pauses timers
// while the app is in the background, so it also updates when the app comes
// back. null = nothing to count, so no timer runs, but coming back still
// updates it: "yesterday" may be days ago by then.

import { useEffect, useState } from 'react'
import { msToNextMinute, type Timestamp } from '../logic'

const isoNow = () => new Date().toISOString()

export function useMinuteNow(since: Timestamp | null): Timestamp {
  const [now, setNow] = useState(isoNow)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      clearTimeout(timer)
      if (since !== null) timer = setTimeout(update, msToNextMinute(since, isoNow()))
    }
    const update = () => {
      setNow(isoNow())
      schedule()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') update()
    }
    schedule()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [since])

  return now
}
