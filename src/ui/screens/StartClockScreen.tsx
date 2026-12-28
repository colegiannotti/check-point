import { useEffect, useState } from 'react'
import { getAppData } from '../../data'
import {
  clockCheck,
  clockDoubtText,
  parseClock,
  routeHash,
  sessionGame,
  type ClockCheck,
  type ClockFields,
  type EntryScreenGame,
  type Id,
} from '../../logic'
import { goBack } from '../navigation'
import { Shell } from '../Shell'
import { useClockWarning } from '../useClockWarning'
import { useTapGuard } from '../useTapGuard'
import { useToast } from '../useToast'
import { ClockCard } from './ClockCard'
import { EntryGameHeader } from './EntryFields'
import { loadHomeRecords } from './loadHomeRecords'
import './screens.css'

// After Start, only while the playthrough has no clock time (P2.16). The
// session is already running, so leaving in any way is fine.
export function StartClockScreen({ sessionId }: { sessionId: Id }) {
  const { repos } = getAppData()
  const showToast = useToast()
  const guard = useTapGuard()
  // undefined = still reading; null = no such running session.
  const [game, setGame] = useState<EntryScreenGame | null | undefined>(undefined)
  const [check, setCheck] = useState<ClockCheck | null>(null)
  const [fields, setFields] = useState<ClockFields>({ hours: '', minutes: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const minutes = parseClock(fields)
  const warning = useClockWarning(minutes, minutes === null || check === null ? null : clockDoubtText(check, minutes))

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const records = await loadHomeRecords(repos)
      const session = records.sessions.find((s) => s.id === sessionId && s.endedAt === null)
      if (cancelled) return
      setGame(session ? sessionGame(session, records) : null)
      if (!session) return
      const now = new Date().toISOString()
      setCheck(clockCheck(records, session.playthroughId, { readAt: now, takenAt: session.startedAt }, now))
    })()
    return () => {
      cancelled = true
    }
  }, [repos, sessionId])

  async function run(what: string, action: () => Promise<void>) {
    if (guard.isStray()) return
    setBusy(true)
    setError(null)
    try {
      await action()
      goBack()
    } catch (saveError) {
      setError(`Couldn't ${what}: ${(saveError as Error).message}`)
      setBusy(false)
    }
  }

  const undo = () =>
    void run('undo', async () => {
      await repos.sessions.softDelete(sessionId)
    })

  const save = (clockMinutes: number) =>
    void run('save the clock time', async () => {
      const reading = await repos.sessions.addStartClock(sessionId, clockMinutes, { clockConfirmed: warning.shown !== null })
      showToast({
        message: 'Clock time saved',
        actionLabel: 'Undo',
        onAction: () => {
          repos.clockReadings.softDelete(reading.id).then(
            () => void (window.location.hash = routeHash({ screen: 'startClock', sessionId })),
            (undoError: unknown) => showToast({ message: `Couldn't undo: ${(undoError as Error).message}` }),
          )
        },
      })
    })

  if (game === undefined || game === null) {
    return (
      <Shell title="Session started">
        {game === undefined ? (
          <p className="muted">Loading…</p>
        ) : (
          <div className="settings-section">
            <p>This session isn’t running any more.</p>
            <a className="btn-secondary" href={routeHash({ screen: 'home' })}>
              Back to Home
            </a>
          </div>
        )}
      </Shell>
    )
  }

  return (
    <Shell title="Session started" action={{ label: 'Undo', onClick: undo, disabled: busy }}>
      <form
        className="entry-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (minutes === null || busy) return
          if (warning.pending) {
            warning.show()
            guard.arm() // Save turns into Save anyway
          } else save(minutes)
        }}
      >
        <EntryGameHeader label="Now playing" game={game} />
        <ClockCard
          source="What does the game say now? Later sessions count on from here."
          fields={fields}
          warning={warning.shown}
          onChange={setFields}
          optional
          showOptional
        />
        {error !== null && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="entry-actions">
          <button type="submit" className="btn-primary clock-start" disabled={minutes === null || busy}>
            {busy ? 'Saving…' : warning.shown !== null ? 'Save anyway' : 'Save'}
          </button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => void run('go back', async () => {})}>
            Skip
          </button>
        </div>
      </form>
    </Shell>
  )
}
