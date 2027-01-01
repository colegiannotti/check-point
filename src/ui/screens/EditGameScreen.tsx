import { useEffect, useState } from 'react'
import { getAppData, SameTitleError } from '../../data'
import {
  alsoDeletes,
  editableGame,
  editGameChanges,
  editGameForm,
  gameTitleProblem,
  knownPlatforms,
  nextEditGameDraft,
  routeHash,
  savedGameForm,
  type EditableGame,
  type EditGameForm as Form,
  type Id,
} from '../../logic'
import { goBack } from '../navigation'
import { Shell } from '../Shell'
import { useDraftWarning, useEditGameDraft } from '../useDrafts'
import { useTapGuard } from '../useTapGuard'
import { useToast } from '../useToast'
import { EditGameForm } from './EditGameForm'
import './screens.css'

type Loaded = { editable: EditableGame; saved: Form; platforms: string[]; alsoDeletes: string | null }

// Editing a saved game (P4a.11), opened from its page. Like Edit Entry
// it reads once when it opens, keeps unsaved changes as a draft, and goes back
// after Save and Delete. Delete's toast offers Undo.
export function EditGameScreen({ gameId }: { gameId: Id }) {
  const { repos, drafts } = getAppData()
  const showToast = useToast()
  const guard = useTapGuard(false)
  const draft = useEditGameDraft(gameId)
  const draftWarning = useDraftWarning()
  // Only an edit brought back from earlier offers the saved version, so the button doesn't pop in while I type.
  const [wasWaiting] = useState(draft !== null)
  // undefined = still reading; null = no such game (or it was deleted).
  const [loaded, setLoaded] = useState<Loaded | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The title a doubt was shown for: another title gets its own.
  const [doubt, setDoubt] = useState<{ title: string; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const [games, playthroughs, sessions, clockReadings, entries] = await Promise.all([
          repos.games.list(),
          repos.playthroughs.list(),
          repos.sessions.list(),
          repos.clockReadings.list(),
          repos.logEntries.list(),
        ])
        if (cancelled) return
        const input = { games, playthroughs, sessions, clockReadings, entries }
        const editable = editableGame(gameId, input)
        setLoaded(
          editable && {
            editable,
            saved: savedGameForm(editable),
            platforms: knownPlatforms(games, playthroughs),
            alsoDeletes: alsoDeletes(gameId, input),
          },
        )
      } catch (loadError) {
        if (!cancelled) setError(`Couldn't open the game: ${(loadError as Error).message}`)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [repos, gameId])

  function change(saved: Form, form: Form) {
    setError(null)
    drafts.setEditGame(gameId, nextEditGameDraft(saved, form))
  }

  async function save({ editable, saved, platforms }: Loaded, form: Form) {
    change(saved, form) // the last dictated words may not be in the draft yet
    const read = editGameChanges(editable, form, platforms, new Date().toISOString())
    if ('problem' in read) {
      setError(read.problem)
      return
    }
    const title = form.title.trim()
    setBusy(true)
    try {
      if (read.changes !== null) await repos.games.edit(gameId, read.changes, { confirmed: doubt?.title === title })
      drafts.setEditGame(gameId, null)
      showToast({ message: 'Changes saved' })
      goBack()
    } catch (failure) {
      if (failure instanceof SameTitleError) {
        setDoubt({ title, text: failure.message })
        guard.arm() // Save changes turns into Save anyway
      } else {
        setError(`Couldn't save: ${(failure as Error).message}`)
      }
      setBusy(false)
    }
  }

  async function remove(title: string) {
    setBusy(true)
    setError(null)
    try {
      await repos.games.softDelete(gameId)
      const unfinished = drafts.getEditGame(gameId)
      drafts.setEditGame(gameId, null)
      showToast({
        message: `Deleted ${title}`,
        actionLabel: 'Undo',
        onAction: () => {
          repos.games.restore(gameId).then(
            () => drafts.setEditGame(gameId, unfinished),
            (failure: unknown) => showToast({ message: `Couldn't undo: ${(failure as Error).message}` }),
          )
        },
      })
      goBack(2) // past the game's page, which is gone too
    } catch (failure) {
      setError(`Couldn't delete: ${(failure as Error).message}`)
      setBusy(false)
    }
  }

  function dropEdit() {
    const unfinished = drafts.getEditGame(gameId)
    setError(null)
    drafts.setEditGame(gameId, null)
    showToast({
      message: 'Changes dropped',
      actionLabel: 'Undo',
      onAction: () => drafts.setEditGame(gameId, drafts.getEditGame(gameId) ?? unfinished),
    })
  }

  const form = loaded && editGameForm(loaded.saved, draft)
  return (
    <Shell title="Edit game" action={wasWaiting && draft !== null && !busy ? { label: 'Use saved', onClick: dropEdit } : undefined}>
      {loaded === undefined ? (
        error === null ? (
          <p className="muted">Loading…</p>
        ) : (
          <p className="form-error" role="alert">
            {error}
          </p>
        )
      ) : loaded === null || !form ? (
        <div className="settings-section">
          <p>This game was deleted or doesn't exist.</p>
          <a className="btn-secondary btn-link" href={routeHash({ screen: 'library' })}>
            Back to Library
          </a>
        </div>
      ) : (
        <EditGameForm
          editable={loaded.editable}
          form={form}
          platforms={loaded.platforms}
          onChange={(next) => change(loaded.saved, next)}
          onSave={(last) => {
            if (!guard.isStray()) void save(loaded, last)
          }}
          canSave={draft !== null && gameTitleProblem(form.title) === null}
          sameTitle={doubt !== null && doubt.title === form.title.trim() ? doubt.text : null}
          alsoDeletes={loaded.alsoDeletes}
          onDelete={() => void remove(loaded.editable.game.title)}
          busy={busy}
          error={error ?? draftWarning}
        />
      )}
    </Shell>
  )
}
