import { useEffect, useState } from 'react'
import { getAppData } from '../../data'
import {
  draftHasText,
  entryFormGame,
  entryScreenGame,
  nextNewDraft,
  routeHash,
  savedToastMessage,
  undoDraft,
  type EntryScreenGame,
  type Game,
  type LogEntry,
  type LogEntryType,
} from '../../logic'
import { goBack } from '../navigation'
import { Shell } from '../Shell'
import { useDraftWarning, useNewDraft } from '../useDrafts'
import { useToast } from '../useToast'
import { EntryForm } from './EntryForm'
import { loadHomeRecords } from './loadHomeRecords'
import './screens.css'

const isoNow = () => new Date().toISOString()

// New Entry (P2.6). Writes to the current game, read once when the screen
// opens (not live), so the toast names the game this screen showed even if
// the current game changes while typing. Every keystroke goes to the draft
// store (P2.15), so leaving never loses the text, and a waiting note opens
// again with its own game. Save → back to Home, where the toast "Saved to
// [game]" offers Undo, which reopens the note.
export function EntryScreen() {
  const { repos, drafts } = getAppData()
  const showToast = useToast()
  const draft = useNewDraft()
  const draftWarning = useDraftWarning()
  // undefined = still reading; current null = no current game.
  const [opened, setOpened] = useState<{ games: Game[]; current: EntryScreenGame | null } | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const records = await loadHomeRecords(repos)
      if (!cancelled) setOpened({ games: records.games, current: entryScreenGame(records) })
    })()
    return () => {
      cancelled = true
    }
  }, [repos])

  const game = opened && entryFormGame(draft, opened.games, opened.current)

  async function save(target: EntryScreenGame, text: string, type: LogEntryType | null) {
    setBusy(true)
    setError(null)
    try {
      const startedAt = drafts.getNew()?.startedAt
      const entry = await repos.logEntries.add({ text, type, gameId: target.gameId, startedAt })
      drafts.setNew(null)
      showToast({
        message: savedToastMessage(target.title),
        actionLabel: 'Undo',
        onAction: () => void undoSave(entry),
      })
      goBack()
    } catch (saveError) {
      setError(`Couldn't save: ${(saveError as Error).message}`)
      setBusy(false)
    }
  }

  // Runs from the toast, usually after this screen has gone.
  async function undoSave(entry: LogEntry) {
    try {
      await repos.logEntries.softDelete(entry.id)
    } catch (undoError) {
      showToast({ message: `Couldn't undo: ${(undoError as Error).message}` })
      return
    }
    const { gameId, text, type, loggedAt } = entry
    const reopened = undoDraft(drafts.getNew(), { gameId, text, type, startedAt: loggedAt })
    if (reopened !== null) {
      drafts.setNew(reopened)
      window.location.hash = routeHash({ screen: 'entry' })
      return
    }
    // A newer note is in the box, so the old one can only go back where it was.
    showToast({
      message: 'Entry deleted',
      actionLabel: 'Undo',
      onAction: () => {
        repos.logEntries.restore(entry.id).catch((restoreError: unknown) => {
          showToast({ message: `Couldn't undo: ${(restoreError as Error).message}` })
        })
      },
    })
  }

  function clear() {
    const old = drafts.getNew()
    drafts.setNew(null)
    if (!draftHasText(old)) return
    showToast({
      message: 'Note cleared',
      actionLabel: 'Undo',
      onAction: () => {
        const restored = undoDraft(drafts.getNew(), old)
        if (restored !== null) drafts.setNew(restored)
        else showToast({ message: 'Not undone: you started a new note' })
      },
    })
  }

  return (
    <Shell title="New entry">
      {game === undefined ? (
        <p className="muted">Loading…</p>
      ) : game === null ? (
        <div className="settings-section">
          <p>Pick a game first. New entries go to the game you're playing.</p>
          <a className="btn-secondary" href={routeHash({ screen: 'home' })}>
            Back to Home
          </a>
        </div>
      ) : (
        <EntryForm
          game={game}
          value={{ text: draft?.text ?? '', type: draft?.type ?? null }}
          onChange={(value) => drafts.setNew(nextNewDraft(drafts.getNew(), { ...value, gameId: game.gameId }, isoNow()))}
          onClear={clear}
          onSave={(text, type) => void save(game, text, type)}
          busy={busy}
          error={error ?? draftWarning}
        />
      )}
    </Shell>
  )
}
