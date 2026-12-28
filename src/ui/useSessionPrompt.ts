// The session pop-up to show right now, or null (P2.10). Also closes sessions
// past their auto-close time.
//
// It checks when the app opens, when a record changes, when the prompt or the
// auto-close comes due (one timer), and when the app comes back to the front:
// iOS pauses timers in the background, so the timer alone would be late.

import { useEffect, useState } from 'react'
import { getAppData } from '../data'
import { msToNextSessionCheck, planAutoClose, sessionPrompt, type Id, type SessionPrompt } from '../logic'
import { loadHomeRecords } from './screens/loadHomeRecords'
import { useLiveData } from './useLiveData'
import { useToast } from './useToast'

const isoNow = () => new Date().toISOString()

/** `openedId`: the session put off with Later that I opened from Home, if any. */
export function useSessionPrompt(openedId: Id | null): SessionPrompt | null {
  const { repos } = getAppData()
  const showToast = useToast()
  const data = useLiveData(async () => ({ records: await loadHomeRecords(repos), readAt: isoNow() }), [repos])
  const [checkedAt, setCheckedAt] = useState(isoNow)

  useEffect(() => {
    if (data === undefined) return
    const { sessions, sessionMaxMinutes } = data.records
    let timer: ReturnType<typeof setTimeout>
    const check = () => {
      clearTimeout(timer)
      const now = isoNow()
      setCheckedAt(now)
      if (planAutoClose(sessions, now, sessionMaxMinutes).length > 0) {
        // The write changes `data`, which brings up the "check it" pop-up.
        repos.sessions.autoCloseOverdue().catch((error: unknown) => {
          showToast({ message: `Couldn't close the old session: ${(error as Error).message}` })
        })
      }
      const wait = msToNextSessionCheck(sessions, now, sessionMaxMinutes)
      if (wait !== null) timer = setTimeout(check, wait)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') check()
    }
    timer = setTimeout(check, 0)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [data, repos, showToast])

  if (data === undefined) return null
  return sessionPrompt(data.records, data.readAt > checkedAt ? data.readAt : checkedAt, openedId)
}
