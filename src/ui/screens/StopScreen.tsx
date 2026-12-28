import { useEffect, useState } from 'react'
import { getAppData, type FinishedStop } from '../../data'
import {
  formatPlaytime,
  nextStopDraft,
  routeHash,
  stopChanges,
  stopClock,
  stopScreen,
  type Id,
  type StopDraft,
  type StopReady,
} from '../../logic'
import { goBack } from '../navigation'
import { Shell } from '../Shell'
import { useClockWarning } from '../useClockWarning'
import { useDraftWarning, useStopDrafts } from '../useDrafts'
import { useTapGuard } from '../useTapGuard'
import { useToast } from '../useToast'
import { loadHomeRecords } from './loadHomeRecords'
import { StopForm } from './StopForm'
import './screens.css'

const isoNow = () => new Date().toISOString()

// The stop screen (P2.16): opens after End has saved the session, so all of it
// is optional. What's typed is kept as a draft until Done, like a new note, and
// waits on Home when I leave without it.
export function StopScreen({ sessionId }: { sessionId: Id }) {
  const { repos, drafts } = getAppData()
  const showToast = useToast()
  const guard = useTapGuard()
  const draft = useStopDrafts().find((d) => d.sessionId === sessionId) ?? null
  const draftWarning = useDraftWarning()
  const [stop, setStop] = useState<ReturnType<typeof stopScreen> | undefined>(undefined)
  const clock = stop?.kind === 'ready' && draft !== null ? stopClock(stop, draft.clock) : null
  const warning = useClockWarning(clock?.minutes ?? null, clock?.warning ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Read once: the session has ended, so nothing here moves on.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const found = stopScreen(await loadHomeRecords(repos), sessionId, isoNow())
      if (!cancelled) setStop(found)
    })()
    return () => {
      cancelled = true
    }
  }, [repos, sessionId])

  const change = (changes: Parameters<typeof nextStopDraft>[2]) =>
    drafts.setStop(sessionId, nextStopDraft(drafts.getStop(sessionId), sessionId, changes, isoNow()))

  async function done(ready: StopReady, text: string) {
    change({ text }) // the last dictated words may not be in the draft yet
    const typed = drafts.getStop(sessionId)
    if (warning.pending) {
      warning.show()
      guard.arm() // Done turns into Save anyway
      return
    }
    setBusy(true)
    setError(null)
    try {
      const changes = stopChanges(ready, typed)
      const finished = await repos.sessions.finish(sessionId, { ...changes, clockConfirmed: warning.shown !== null })
      drafts.setStop(sessionId, null)
      const minutes = (Date.parse(changes.endedAt ?? ready.endedAt) - Date.parse(ready.startedAt)) / 60_000
      showToast({
        message: `Session ended · ${formatPlaytime(Math.floor(minutes))}`,
        ...(finished.noteId !== null || finished.readingId !== null
          ? { actionLabel: 'Undo', onAction: () => void undoDone(finished, typed) }
          : {}),
      })
      goBack()
    } catch (saveError) {
      setError(`Couldn't save: ${(saveError as Error).message}`)
      setBusy(false)
    }
  }

  // Runs from the toast, after this screen has gone: opens it again as it was.
  async function undoDone(finished: FinishedStop, typed: StopDraft | null) {
    try {
      await repos.sessions.undoFinish(finished)
      drafts.setStop(sessionId, typed)
      window.location.hash = routeHash({ screen: 'stop', sessionId })
    } catch (undoError) {
      showToast({ message: `Couldn't undo: ${(undoError as Error).message}` })
    }
  }

  // The session runs on. A typed note stays with it, for the next End.
  async function undoEnd() {
    if (guard.isStray()) return
    setBusy(true)
    setError(null)
    try {
      await repos.sessions.reopen(sessionId)
      goBack()
    } catch (undoError) {
      setError(`Couldn't undo: ${(undoError as Error).message}`)
      setBusy(false)
    }
  }

  if (stop?.kind !== 'ready') {
    return (
      <Shell title="Session ended">
        {stop === undefined ? (
          <p className="muted">Loading…</p>
        ) : (
          <div className="settings-section">
            <p>This session is running or was deleted, so there’s nothing to add here.</p>
            <a className="btn-secondary" href={routeHash({ screen: 'home' })}>
              Back to Home
            </a>
          </div>
        )}
      </Shell>
    )
  }

  return (
    <Shell
      title="Session ended"
      action={stop.canUndo ? { label: 'Undo', onClick: () => void undoEnd(), disabled: busy } : undefined}
    >
      <StopForm
        stop={stop}
        draft={draft}
        onChange={change}
        onDone={(text) => {
          if (!guard.isStray()) void done(stop, text)
        }}
        warning={warning.shown}
        busy={busy}
        error={error ?? draftWarning}
      />
    </Shell>
  )
}
