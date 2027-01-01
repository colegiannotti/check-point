import { useEffect, useState } from 'react'
import { getAppData, type SavedWeekly } from '../../data'
import { nextWeeklyDraft, routeHash, weeklyAnswer, weeklyChanges, weeklyDue, withNewSave, type WeeklyChanges, type WeeklyDraft } from '../../logic'
import { goBack } from '../navigation'
import { Shell } from '../Shell'
import { useClockWarning } from '../useClockWarning'
import { useDraftWarning, useWeeklyDraft } from '../useDrafts'
import { useTapGuard } from '../useTapGuard'
import { useToast } from '../useToast'
import { loadHomeRecords, type HomeRecords } from './loadHomeRecords'
import { WeeklyForm } from './WeeklyForm'
import './screens.css'

const isoNow = () => new Date().toISOString()

// The weekly check-in (P2.22): one list of the games I'm playing, each with its
// in-game clock. Nothing is saved before Done. What's typed is a draft until
// then, and Home's row brings it back when I leave without it.
export function WeeklyScreen() {
  const { repos, drafts } = getAppData()
  const showToast = useToast()
  const guard = useTapGuard()
  const draft = useWeeklyDraft()
  const draftWarning = useDraftWarning()
  const [opened, setOpened] = useState<{ records: HomeRecords; at: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Read once: nothing else can log a game while this is on screen.
  useEffect(() => {
    let cancelled = false
    void loadHomeRecords(repos).then((records) => {
      if (!cancelled) setOpened({ records, at: isoNow() })
    })
    return () => {
      cancelled = true
    }
  }, [repos])

  const answer = opened && weeklyAnswer(opened.records, draft, opened.at)
  const doubts = answer?.rows.flatMap((r) => r.warning ?? []) ?? []
  const warning = useClockWarning(JSON.stringify([draft?.fields, draft?.newSaves]), doubts.length > 0 ? doubts.join(' ') : null)

  async function save(changes: WeeklyChanges, typed: WeeklyDraft | null, message: string) {
    setBusy(true)
    setError(null)
    try {
      const saved = await repos.weekly.save(changes, { confirmed: warning.shown !== null })
      drafts.setWeekly(null)
      showToast({ message, actionLabel: 'Undo', onAction: () => void undo(saved, typed) })
      goBack()
    } catch (saveError) {
      setError(`Couldn't save: ${(saveError as Error).message}`)
      setBusy(false)
    }
  }

  function done() {
    if (opened === null || draft === null || guard.isStray()) return
    if (warning.pending) {
      warning.show()
      guard.arm() // Done turns into Save anyway
      return
    }
    void save(weeklyChanges(opened.records, draft, opened.at), draft, 'Check-in saved')
  }

  function skip() {
    if (!guard.isStray()) void save({ readAt: isoNow(), clocks: [] }, draft, 'Skipped this week')
  }

  // Runs from the toast, after this screen has gone: opens it again as it was.
  async function undo(saved: SavedWeekly, typed: WeeklyDraft | null) {
    try {
      await repos.weekly.undo(saved)
      drafts.setWeekly(typed)
      window.location.hash = routeHash({ screen: 'weekly' })
    } catch (undoError) {
      showToast({ message: `Couldn't undo: ${(undoError as Error).message}` })
    }
  }

  return (
    <Shell title="Weekly check-in">
      {opened === null || answer === null ? (
        <p className="muted">Loading…</p>
      ) : answer.rows.length === 0 ? (
        <div className="settings-section">
          <p>No game you’re playing is logged once a week.</p>
          <a className="btn-secondary" href={routeHash({ screen: 'library' })}>
            Open the Library
          </a>
        </div>
      ) : (
        <WeeklyForm
          answer={answer}
          draft={draft}
          onChange={(playthroughId, fields) =>
            drafts.setWeekly(nextWeeklyDraft(drafts.getWeekly(), playthroughId, fields, isoNow()))
          }
          onNewSave={(playthroughId, isNew) => draft && drafts.setWeekly(withNewSave(draft, playthroughId, isNew))}
          onDone={done}
          onSkip={weeklyDue(opened.records, opened.at) ? skip : null}
          showWarnings={warning.shown !== null}
          busy={busy}
          error={error ?? draftWarning}
        />
      )}
    </Shell>
  )
}
