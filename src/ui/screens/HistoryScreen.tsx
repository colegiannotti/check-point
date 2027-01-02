import { useLayoutEffect } from 'react'
import { getAppData } from '../../data'
import { playHistory, routeHash, type Id } from '../../logic'
import { startNavigation } from '../navigation'
import { Shell } from '../Shell'
import { useLiveData } from '../useLiveData'
import { HistoryRows } from './HistoryRows'
import { loadHomeRecords } from './loadHomeRecords'
import './screens.css'

// All of one game's sessions and clock times, newest first (P4a.6), opened by
// "See all" on its page.
export function HistoryScreen({ gameId }: { gameId: Id }) {
  const { repos } = getAppData()
  const history = useLiveData(async () => playHistory(gameId, await loadHomeRecords(repos), new Date().toISOString()), [repos, gameId])

  // Back from one of them, a long list is where I left it.
  const loaded = history !== undefined
  useLayoutEffect(() => {
    if (loaded) startNavigation().restoreScroll()
  }, [loaded])

  return (
    <Shell title="Play history">
      {history === undefined ? (
        <p className="muted">Loading…</p>
      ) : history === null ? (
        <div className="settings-section">
          <p>This game was deleted or doesn't exist.</p>
          <a className="btn-secondary btn-link" href={routeHash({ screen: 'library' })}>
            Back to Library
          </a>
        </div>
      ) : (
        <div onClick={() => startNavigation().keepScroll()}>
          <div className="history-head">
            <h2 className="notes-game">{history.title}</h2>
            {history.addTo !== null && (
              <a className="history-add" href={routeHash({ screen: 'addClock', playthroughId: history.addTo })} aria-label="Add a clock time">
                + Add
              </a>
            )}
          </div>
          {history.count === 0 && <p className="muted">No sessions or clock times yet.</p>}
          {history.groups.map((group) => (
            <section key={group.runId} className="history-group" aria-label={group.heading ?? 'Sessions and clock times'}>
              {group.heading !== null && <h3 className="settings-heading">{group.heading}</h3>}
              <HistoryRows rows={group.rows} />
            </section>
          ))}
        </div>
      )}
    </Shell>
  )
}
