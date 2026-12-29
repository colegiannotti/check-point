import { useEffect, useState } from 'react'
import { getAppData, type SavedCheckpoint } from '../../data'
import {
  checkpointAnswer,
  checkpointChanges,
  checkpointScreen,
  nextCheckpointDraft,
  routeHash,
  type CheckpointDraft,
  type CheckpointDraftChange,
  type Id,
} from '../../logic'
import { goBack } from '../navigation'
import { Shell } from '../Shell'
import { useClockWarning } from '../useClockWarning'
import { useCheckpointDrafts, useDraftWarning } from '../useDrafts'
import { useTapGuard } from '../useTapGuard'
import { useToast } from '../useToast'
import { CheckpointForm } from './CheckpointForm'
import { loadHomeRecords, type HomeRecords } from './loadHomeRecords'
import './screens.css'

const isoNow = () => new Date().toISOString()

// The Checkpoint screen (P2.19): logging a game I only log when I stop. Nothing
// is saved before Done. What's typed is a draft until then, and waits on Home
// when I leave without it.
export function CheckpointScreen({ playthroughId }: { playthroughId: Id }) {
  const { repos, drafts } = getAppData()
  const showToast = useToast()
  const guard = useTapGuard()
  const draft = useCheckpointDrafts().find((d) => d.playthroughId === playthroughId) ?? null
  const draftWarning = useDraftWarning()
  const [opened, setOpened] = useState<{ records: HomeRecords; at: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Read once: nothing else can log this game while this is on screen.
  useEffect(() => {
    let cancelled = false
    void loadHomeRecords(repos).then((records) => {
      if (!cancelled) setOpened({ records, at: isoNow() })
    })
    return () => {
      cancelled = true
    }
  }, [repos])

  const answer = opened && checkpointAnswer(opened.records, playthroughId, draft, opened.at)
  const warning = useClockWarning(answer?.minutes ?? null, answer?.warning ?? null)

  const change = (changes: CheckpointDraftChange) =>
    drafts.setCheckpoint(playthroughId, nextCheckpointDraft(drafts.getCheckpoint(playthroughId), playthroughId, changes, isoNow()))

  async function done(text: string) {
    change({ text }) // the last dictated words may not be in the draft yet
    const typed = drafts.getCheckpoint(playthroughId)
    if (warning.pending) {
      warning.show()
      guard.arm() // Done turns into Save anyway
      return
    }
    setBusy(true)
    setError(null)
    try {
      const saved = await repos.checkpoints.save(playthroughId, checkpointChanges(typed), { confirmed: warning.shown !== null })
      drafts.setCheckpoint(playthroughId, null)
      showToast({ message: 'Checkpoint saved', actionLabel: 'Undo', onAction: () => void undo(saved, typed) })
      goBack()
    } catch (saveError) {
      setError(`Couldn't save: ${(saveError as Error).message}`)
      setBusy(false)
    }
  }

  // Runs from the toast, after this screen has gone: opens it again as it was.
  async function undo(saved: SavedCheckpoint, typed: CheckpointDraft | null) {
    try {
      await repos.checkpoints.undo(saved)
      drafts.setCheckpoint(playthroughId, typed)
      window.location.hash = routeHash({ screen: 'checkpoint', playthroughId })
    } catch (undoError) {
      showToast({ message: `Couldn't undo: ${(undoError as Error).message}` })
    }
  }

  const ready = opened && checkpointScreen(opened.records, playthroughId, opened.at)
  return (
    <Shell title="Checkpoint">
      {ready === null ? (
        <p className="muted">Loading…</p>
      ) : ready.kind === 'unavailable' ? (
        <div className="settings-section">
          <p>This game was deleted, so there’s nothing to log here.</p>
          <a className="btn-secondary" href={routeHash({ screen: 'home' })}>
            Back to Home
          </a>
        </div>
      ) : (
        <CheckpointForm
          ready={ready}
          draft={draft}
          onChange={change}
          onDone={(text) => {
            if (!guard.isStray()) void done(text)
          }}
          canSave={answer?.canSave ?? false}
          warning={warning.shown}
          busy={busy}
          error={error ?? draftWarning}
        />
      )}
    </Shell>
  )
}
