import { useLayoutEffect } from 'react'
import { getAppData } from '../../data'
import { gameNotes, noteLabel, routeHash, type Id } from '../../logic'
import { startNavigation } from '../navigation'
import { Shell } from '../Shell'
import { useLiveData } from '../useLiveData'
import { NoteRow } from './NoteRow'
import './screens.css'

// All of one game's notes, newest first (P2.18). Tapping one opens Edit Entry,
// and going back lands here again. Game Detail's timeline (P4a.7) grows out of this.
export function NotesScreen({ gameId }: { gameId: Id }) {
  const { repos } = getAppData()
  const data = useLiveData(async () => {
    const [game, entries] = await Promise.all([repos.games.get(gameId), repos.logEntries.list()])
    return { game, notes: gameNotes(gameId, entries), now: new Date().toISOString() }
  }, [repos, gameId])

  // Back from a note, a long list is where I left it.
  const loaded = data !== undefined
  useLayoutEffect(() => {
    if (loaded) startNavigation().restoreScroll()
  }, [loaded])

  return (
    <Shell title="Your notes">
      {data === undefined ? (
        <p className="muted">Loading…</p>
      ) : !data.game ? (
        <div className="settings-section">
          <p>This game was deleted or doesn't exist.</p>
          <a className="btn-secondary" href={routeHash({ screen: 'home' })}>
            Back to Home
          </a>
        </div>
      ) : (
        <section aria-label="Notes">
          <h2 className="notes-game">{data.game.title}</h2>
          {data.notes.length === 0 ? (
            <p className="muted">No notes yet.</p>
          ) : (
            <ul className="notes-list" onClick={() => startNavigation().keepScroll()}>
              {data.notes.map((note) => (
                <li key={note.id}>
                  <NoteRow id={note.id} label={noteLabel(note, data.now)} text={note.text} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </Shell>
  )
}
