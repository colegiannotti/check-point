import { useEffect, useState } from 'react'
import { getAppData } from '../../data'
import {
  editFormValues,
  entrySessionOptions,
  nextEditDraft,
  routeHash,
  type EntryDraft,
  type EntryScreenGame,
  type Id,
  type LogEntry,
  type Session,
  type Timestamp,
} from '../../logic'
import { goBack } from '../navigation'
import { Shell } from '../Shell'
import { useDraftWarning, useEditDraft } from '../useDrafts'
import { useToast } from '../useToast'
import { EditEntryForm } from './EditEntryForm'
import './screens.css'

type Loaded = { game: EntryScreenGame; entry: LogEntry; sessions: Session[]; now: Timestamp }

// Edit Entry (P2.7), opened by tapping an entry. Like New Entry it reads once
// when it opens (not live), so nothing can replace the text while I type.
// Unsaved changes are kept as a draft, apart from the saved entry (P2.15).
// Save and Delete both go back; Delete's toast offers Undo.
export function EditEntryScreen({ entryId }: { entryId: Id }) {
  const { repos, drafts } = getAppData()
  const showToast = useToast()
  const draft = useEditDraft(entryId)
  const draftWarning = useDraftWarning()
  // Only an edit brought back from earlier offers the saved version, so the line doesn't pop in while I type.
  const [wasWaiting] = useState(draft !== null)
  // undefined = still reading; null = no such entry (or it was deleted).
  const [loaded, setLoaded] = useState<Loaded | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const entry = await repos.logEntries.get(entryId)
        const game = entry && (await repos.games.get(entry.gameId))
        const [sessions, playthroughs] = await Promise.all([repos.sessions.list(), repos.playthroughs.list()])
        if (cancelled) return
        setLoaded(
          entry && game
            ? {
                game: { gameId: game.id, title: game.title, coverArtUrl: game.coverArtUrl },
                entry,
                sessions: entrySessionOptions(game.id, sessions, playthroughs),
                now: new Date().toISOString(),
              }
            : null,
        )
      } catch (loadError) {
        if (!cancelled) setError(`Couldn't open the entry: ${(loadError as Error).message}`)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [repos, entryId])

  async function save(changes: Partial<EntryDraft>) {
    setBusy(true)
    setError(null)
    try {
      await repos.logEntries.edit(entryId, changes)
      drafts.setEdit(entryId, null)
      showToast({ message: 'Changes saved' })
      goBack()
    } catch (saveError) {
      setError(`Couldn't save: ${(saveError as Error).message}`)
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    setError(null)
    try {
      await repos.logEntries.softDelete(entryId)
      const unfinished = drafts.getEdit(entryId)
      drafts.setEdit(entryId, null)
      showToast({
        message: 'Entry deleted',
        actionLabel: 'Undo',
        onAction: () => {
          repos.logEntries.restore(entryId).then(
            () => drafts.setEdit(entryId, unfinished),
            (undoError: unknown) => showToast({ message: `Couldn't undo: ${(undoError as Error).message}` }),
          )
        },
      })
      goBack()
    } catch (deleteError) {
      setError(`Couldn't delete: ${(deleteError as Error).message}`)
      setBusy(false)
    }
  }

  function dropEdit() {
    const unfinished = drafts.getEdit(entryId)
    drafts.setEdit(entryId, null)
    showToast({
      message: 'Changes dropped',
      actionLabel: 'Undo',
      onAction: () => {
        if (drafts.getEdit(entryId) === null) drafts.setEdit(entryId, unfinished)
        else showToast({ message: 'Not undone: you started a new edit' })
      },
    })
  }

  return (
    <Shell title="Edit entry">
      {loaded === undefined ? (
        error === null ? (
          <p className="muted">Loading…</p>
        ) : (
          <p className="form-error" role="alert">
            {error}
          </p>
        )
      ) : loaded === null ? (
        <div className="settings-section">
          <p>This entry was deleted or doesn't exist.</p>
          <a className="btn-secondary" href={routeHash({ screen: 'home' })}>
            Back to Home
          </a>
        </div>
      ) : (
        <EditEntryForm
          {...loaded}
          value={editFormValues(loaded.entry, draft, loaded.sessions)}
          onChange={(value) => drafts.setEdit(entryId, nextEditDraft(loaded.entry, value, loaded.sessions))}
          onUseSaved={wasWaiting && draft !== null ? dropEdit : undefined}
          onSave={(changes) => void save(changes)}
          onDelete={() => void remove()}
          busy={busy}
          error={error ?? draftWarning}
        />
      )}
    </Shell>
  )
}
