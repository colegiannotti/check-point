import { useEffect, useRef, useState, type ReactNode } from 'react'
import { getAppData } from '../data'
import { SessionCheckForm } from './screens/SessionCheckForm'
import { StillPlayingCard } from './screens/StillPlayingCard'
import { useSessionPrompt } from './useSessionPrompt'
import { useTapGuard } from './useTapGuard'
import { useToast } from './useToast'
import { WaitingSessionContext } from './useWaitingSession'
import './SessionWatch.css'

type Props = {
  /** True while I'm typing (a note, or the screens after Start and End): old sessions still close, but the questions wait until I leave (P2.15). */
  quiet: boolean
  /** The current screen. It stays mounted under a pop-up, so nothing on it is lost. */
  children: ReactNode
}

// The session pop-ups, over whatever screen is showing (P2.10): "Are you still
// playing?", and checking when a session ended, after No or an auto-close.
// They have no close button: every one can be answered with a single tap, and
// the check can be put off with Later (P2.17).
export function SessionWatch({ quiet, children }: Props) {
  const { repos } = getAppData()
  // The session put off with Later whose row on Home I tapped.
  const [openedId, setOpenedId] = useState<string | null>(null)
  const due = useSessionPrompt(openedId)
  const showToast = useToast()
  const prompt = quiet ? null : due
  // The session I just answered No for: "I just stopped" is a likely answer there.
  const [justStoppedId, setJustStoppedId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The next question can come up where this one was, so the second tap of a
  // double tap would answer that one too.
  const guard = useTapGuard(false)

  async function save(what: string, action: () => Promise<void>) {
    if (guard.isStray()) return
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (saveError) {
      setError(`Couldn't ${what}: ${(saveError as Error).message}`)
    } finally {
      guard.arm()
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
      // Saved at once, so walking away loses nothing. Unchecked, because I may be
      // seeing the question long after I stopped: the check pop-up follows.
      const tappedAt = new Date().toISOString()
      const session = await repos.sessions.end(sessionId, { endedAt: tappedAt, unchecked: true })
      // Answered too late, it gets the auto-close end time instead.
      if (session.endedAt === tappedAt) setJustStoppedId(sessionId)
    })

  // Answered either way, the row that opened it (if any) has done its job.
  const later = (sessionId: string) =>
    save('put that off', async () => {
      await repos.sessions.postpone(sessionId)
      setOpenedId(null)
      setJustStoppedId(null) // by the time I come back, "I just stopped" isn't true
    })

  // Not sure, or Save with only a clock time that can't tell the length.
  const untimed = (sessionId: string, clockMinutes: number | undefined) =>
    save('save the session', async () => {
      const saved = await repos.sessions.markUntimed(sessionId, { clockMinutes })
      setOpenedId(null)
      showToast({
        message: clockMinutes === undefined ? 'Saved as an untimed session' : 'Clock time saved',
        actionLabel: 'Undo',
        onAction: () => {
          repos.sessions.undoUntimed(saved).catch((undoError: unknown) => {
            showToast({ message: `Couldn't undo: ${(undoError as Error).message}` })
          })
        },
      })
    })

  let sheet: { key: string; label: string; content: ReactNode } | null = null
  if (prompt?.kind === 'stillPlaying') {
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
      label: 'How long did you play?',
      content: (
        <SessionCheckForm
          prompt={prompt}
          justStopped={prompt.sessionId === justStoppedId}
          onSave={(changes) =>
            void save('save the session', async () => {
              await repos.sessions.reviewAutoClose(prompt.sessionId, changes)
              setOpenedId(null)
            })
          }
          onUntimed={(clockMinutes) => void untimed(prompt.sessionId, clockMinutes)}
          onLater={() => void later(prompt.sessionId)}
          busy={busy}
          error={error}
        />
      ),
    }
  }

  return (
    <WaitingSessionContext value={setOpenedId}>
      <div className="screen-layer" inert={sheet !== null}>
        {children}
      </div>
      {sheet !== null && (
        <Sheet key={sheet.key} label={sheet.label}>
          {sheet.content}
        </Sheet>
      )}
    </WaitingSessionContext>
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
