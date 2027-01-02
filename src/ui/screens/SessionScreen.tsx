import { useState } from 'react'
import { getAppData } from '../../data'
import { routeHash, sessionDetail, type Id } from '../../logic'
import { goBack } from '../navigation'
import { Shell } from '../Shell'
import { useLiveData } from '../useLiveData'
import { useTapGuard } from '../useTapGuard'
import { useUndoToast } from '../useToast'
import { ChevronIcon } from './ChevronIcon'
import { EntryGameHeader } from './EntryFields'
import { loadHomeRecords } from './loadHomeRecords'
import './screens.css'

// One session (P4a.6): its clock times can be changed, and a session started by
// mistake deleted.
export function SessionScreen({ sessionId }: { sessionId: Id }) {
  const { repos } = getAppData()
  const showUndo = useUndoToast()
  const guard = useTapGuard()
  const detail = useLiveData(async () => sessionDetail(sessionId, await loadHomeRecords(repos), new Date().toISOString()), [repos, sessionId])
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove() {
    if (guard.isStray()) return
    setDeleting(true)
    setError(null)
    try {
      await repos.sessions.softDelete(sessionId)
      showUndo('Session deleted', () => repos.sessions.restore(sessionId))
      goBack()
    } catch (failure) {
      setError(`Couldn't delete it: ${(failure as Error).message}`)
      setDeleting(false)
    }
  }

  return (
    <Shell title="Session">
      {detail === undefined || (detail === null && deleting) ? (
        <p className="muted">{deleting ? 'Deleting…' : 'Loading…'}</p>
      ) : detail === null ? (
        <div className="settings-section">
          <p>This session was deleted or doesn't exist.</p>
          <a className="btn-secondary btn-link" href={routeHash({ screen: 'home' })}>
            Back to Home
          </a>
        </div>
      ) : (
        <div className="entry-form">
          <EntryGameHeader label="Session of" game={detail.game} />
          <section className="settings-section" aria-label="Session">
            <p className="game-playtime">{detail.length}</p>
            <p className="muted">
              {detail.day} · {detail.times}
            </p>
          </section>
          {detail.clockTimes.length > 0 && (
            <section className="settings-section" aria-label="In-game clock">
              <h2 className="settings-heading">In-game clock</h2>
              <ul className="history-list">
                {detail.clockTimes.map((c) => (
                  <li key={c.readingId}>
                    <a className="history-row" href={routeHash({ screen: 'editClock', readingId: c.readingId })}>
                      <span className="history-main">{c.label}</span>
                      <span className="history-clock">{c.clock}</span>
                      <ChevronIcon />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {error !== null && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="entry-actions">
            <button type="button" className="btn-danger" disabled={deleting} onClick={() => void remove()}>
              Delete session
            </button>
            <p className="game-delete-hint">{detail.deleting}</p>
          </div>
        </div>
      )}
    </Shell>
  )
}
