import { useEffect, useRef, useState, type ReactNode } from 'react'
import { getAppData } from '../data'
import { endSessionPrompt, formatPlaytime, formatTimeOfDay, type EndSessionReady } from '../logic'
import { AutoClosedForm } from './screens/AutoClosedForm'
import { ClockForm } from './screens/ClockForm'
import { loadHomeRecords } from './screens/loadHomeRecords'
import { StillPlayingCard } from './screens/StillPlayingCard'
import { useSessionPrompt } from './useSessionPrompt'
import './SessionWatch.css'

type Props = {
  /** True while a pop-up would get in the way (the End session screen). */
  paused: boolean
  /** The current screen. It stays mounted under a pop-up, so a half-typed note survives. */
  children: ReactNode
}

// The session pop-ups, over whatever screen is showing (P2.10): "Are you still
// playing?", its clock step after No, and checking an auto-closed session.
// They have no close button: every one can be answered with a single tap.
export function SessionWatch({ paused, children }: Props) {
  const { repos } = getAppData()
  const prompt = useSessionPrompt(paused)
  // Set after No: the session is already saved as ended, only the clock time is left.
  const [ended, setEnded] = useState<EndSessionReady | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(what: string, action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (saveError) {
      setError(`Couldn't ${what}: ${(saveError as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const stillPlaying = (sessionId: string) =>
    save('save that', async () => {
      // Answered too late (the phone was asleep): it closes, and the check pop-up follows.
      if ((await repos.sessions.autoCloseOverdue()).length > 0) return
      await repos.sessions.confirmStillPlaying(sessionId)
    })

  const stopped = (sessionId: string) =>
    save('end the session', async () => {
      const tappedAt = new Date().toISOString()
      const clock = endSessionPrompt(await loadHomeRecords(repos), tappedAt)
      const session = await repos.sessions.end(sessionId, { endedAt: tappedAt })
      // Too late gives the auto-close end time; the check pop-up asks for the clock then.
      if (!session.autoClosed && clock.kind === 'ready') setEnded(clock)
    })

  const saveClock = ({ sessionId, endsAt }: EndSessionReady, inGameMinutes: number) =>
    save('save the clock time', async () => {
      const session = await repos.sessions.get(sessionId)
      if (session) {
        await repos.clockReadings.create({
          playthroughId: session.playthroughId,
          sessionId,
          inGameMinutes,
          takenAt: endsAt,
          source: 'sessionEnd',
        })
      }
      setEnded(null)
    })

  let sheet: { key: string; label: string; content: ReactNode } | null = null
  if (ended !== null) {
    sheet = {
      key: `clock-${ended.sessionId}`,
      label: 'Session ended',
      content: (
        <ClockForm
          game={ended.game}
          gameLabel="Session ended"
          detail={`Ended at ${formatTimeOfDay(ended.endsAt)} · ${formatPlaytime(Math.floor(ended.sessionMinutes))} session`}
          estimate={ended}
          submitLabel="Save clock time"
          busyLabel="Saving…"
          onSubmit={(minutes) => void saveClock(ended, minutes)}
          onSkip={() => {
            setError(null)
            setEnded(null)
          }}
          busy={busy}
          error={error}
        />
      ),
    }
  } else if (prompt?.kind === 'stillPlaying') {
    sheet = {
      key: `ask-${prompt.sessionId}`,
      label: 'Are you still playing?',
      content: (
        <StillPlayingCard
          prompt={prompt}
          onYes={() => void stillPlaying(prompt.sessionId)}
          onNo={() => void stopped(prompt.sessionId)}
          busy={busy}
          error={error}
        />
      ),
    }
  } else if (prompt?.kind === 'review') {
    sheet = {
      key: `review-${prompt.sessionId}`,
      label: 'Session closed automatically',
      content: (
        <AutoClosedForm
          prompt={prompt}
          onSave={(changes) =>
            void save('save the session', async () => {
              await repos.sessions.reviewAutoClose(prompt.sessionId, changes)
            })
          }
          busy={busy}
          error={error}
        />
      ),
    }
  }

  return (
    <>
      <div className="screen-layer" inert={sheet !== null}>
        {children}
      </div>
      {sheet !== null && (
        <Sheet key={sheet.key} label={sheet.label}>
          {sheet.content}
        </Sheet>
      )}
    </>
  )
}

function Sheet({ label, children }: { label: string; children: ReactNode }) {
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
