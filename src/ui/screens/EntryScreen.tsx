import { useEffect, useState } from 'react'
import { getAppData } from '../../data'
import { entryScreenGame, routeHash, savedToastMessage, type EntryScreenGame, type LogEntryType } from '../../logic'
import { Shell } from '../Shell'
import { useToast } from '../useToast'
import { EntryForm } from './EntryForm'
import './screens.css'

// New Entry (P2.6). Writes to the current game, read once when the screen
// opens (not live), so the toast names the game this screen showed even if
// the current game changes while typing. Save → back to Home, where the toast
// "Saved to [game]" offers Undo (soft-deletes the entry) for a few seconds.
export function EntryScreen() {
  const { repos } = getAppData()
  const showToast = useToast()
  // undefined = still reading; null = no current game.
  const [game, setGame] = useState<EntryScreenGame | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [games, playthroughs, sessions, entries, clockReadings, settings] = await Promise.all([
        repos.games.list(),
        repos.playthroughs.list(),
        repos.sessions.list(),
        repos.logEntries.list(),
        repos.clockReadings.list(),
        repos.settings.get(),
      ])
      const found = entryScreenGame({ games, playthroughs, sessions, entries, clockReadings, pinnedGameId: settings.pinnedGameId })
      if (!cancelled) setGame(found)
    })()
    return () => {
      cancelled = true
    }
  }, [repos])

  async function save(target: EntryScreenGame, text: string, type: LogEntryType | null) {
    setBusy(true)
    setError(null)
    try {
      const entry = await repos.logEntries.add({ text, type, gameId: target.gameId })
      showToast({
        message: savedToastMessage(target.title),
        actionLabel: 'Undo',
        onAction: () => {
          repos.logEntries.softDelete(entry.id).catch((undoError: unknown) => {
            showToast({ message: `Couldn't undo: ${(undoError as Error).message}` })
          })
        },
      })
      // replace, not a new history entry: Back from Home shouldn't reopen the form.
      window.location.replace(routeHash({ screen: 'home' }))
    } catch (saveError) {
      setError(`Couldn't save: ${(saveError as Error).message}`)
      setBusy(false)
    }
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
        <EntryForm game={game} onSave={(text, type) => void save(game, text, type)} busy={busy} error={error} />
      )}
    </Shell>
  )
}
