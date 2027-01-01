import { useLayoutEffect, useState } from 'react'
import { getAppData } from '../../data'
import { canPin, libraryView, routeHash, type Id, type LibraryFilter } from '../../logic'
import { startNavigation } from '../navigation'
import { Shell } from '../Shell'
import { useLiveData } from '../useLiveData'
import { usePin } from '../usePin'
import { useToast, useUndoToast } from '../useToast'
import { LibraryRow } from './LibraryRow'
import { QueueList } from './QueueList'
import './screens.css'

// All games by stage, with filters and search (P4a.2). Tapping a game opens its
// page (P4a.5). Holding a game pins it at once. Up next can be dragged into
// another order (P4a.3, QueueList).
export function LibraryScreen() {
  const { repos } = getAppData()
  const data = useLiveData(async () => {
    const [games, playthroughs, sessions, clockReadings, settings] = await Promise.all([
      repos.games.list(),
      repos.playthroughs.list(),
      repos.sessions.list(),
      repos.clockReadings.list(),
      repos.settings.get(),
    ])
    const { pinnedGameId } = settings
    return { records: { games, playthroughs, sessions, clockReadings, pinnedGameId }, readAt: new Date().toISOString() }
  }, [repos])

  // Back from a game's page, the list is as I left it: same filter, search and place.
  const [kept] = useState(() => startNavigation().keptView() as { filter: LibraryFilter; search: string } | undefined)
  const [filter, setFilter] = useState<LibraryFilter>(kept?.filter ?? 'all')
  const [search, setSearch] = useState(kept?.search ?? '')
  const showToast = useToast()
  const showUndo = useUndoToast()
  const setPin = usePin()

  const loaded = data !== undefined
  useLayoutEffect(() => {
    if (loaded) startNavigation().restoreScroll()
  }, [loaded])

  const view = data && libraryView(data.records, { filter, search }, data.readAt)

  function open(gameId: Id) {
    startNavigation().keepScroll({ filter, search })
    window.location.hash = routeHash({ screen: 'game', gameId })
  }

  async function hold(gameId: Id, pinned: boolean) {
    const held = data?.records.games.find((g) => g.id === gameId)
    if (held && !canPin(held)) {
      showToast({ message: "This game has ended, so it can't be pinned" })
      return
    }
    try {
      await setPin(pinned ? null : gameId)
    } catch (failure) {
      showToast({ message: `Couldn't pin it: ${(failure as Error).message}` })
    }
  }

  async function place(gameId: Id, to: number, from: number) {
    try {
      await repos.games.placeInQueue(gameId, to)
    } catch (failure) {
      showToast({ message: `Couldn't move it: ${(failure as Error).message}` })
      throw failure
    }
    showUndo(`Now #${to + 1} in Up next`, () => repos.games.placeInQueue(gameId, from))
  }

  return (
    <Shell tab="library" title="Library">
      {data === undefined || view === undefined ? (
        <p className="muted">Loading…</p>
      ) : data.records.games.length === 0 ? (
        <div className="settings-section">
          <p>No games yet.</p>
          <a className="btn-secondary btn-link" href={routeHash({ screen: 'addGame', stage: 'backlog' })}>
            Add a game
          </a>
        </div>
      ) : (
        <div className="library">
          <div className="library-top">
            <input
              type="search"
              className="settings-code-input"
              aria-label="Search your library"
              placeholder="Search your library"
              autoComplete="off"
              autoCorrect="off"
              enterKeyHint="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur() // puts the keyboard away
              }}
            />
            <a className="btn-secondary btn-link library-add" href={routeHash({ screen: 'addGame', stage: 'backlog' })} aria-label="Add a game">
              + Add
            </a>
          </div>
          <div className="library-filters" role="group" aria-label="Filter">
            {view.filters.map((f) => (
              <button
                key={f.filter}
                type="button"
                className="library-filter"
                aria-pressed={f.filter === filter}
                onClick={() => setFilter(f.filter)}
              >
                {f.label} <span className="library-count">{f.count}</span>
              </button>
            ))}
          </div>
          {view.groups.length === 0 && (
            <p className="muted">{search.trim() === '' ? 'No games here now.' : `No games here match “${search.trim()}”.`}</p>
          )}
          {view.groups.map((group) => (
            <section key={group.stage} aria-labelledby={`library-${group.stage}`}>
              <h2 className="library-heading" id={`library-${group.stage}`}>
                {group.label}
              </h2>
              {group.canReorder ? (
                <QueueList
                  labelledBy={`library-${group.stage}`}
                  rows={group.rows}
                  onOpen={(row) => open(row.id)}
                  onHold={(row) => void hold(row.id, row.pinned)}
                  onPlace={(row, to, from) => place(row.id, to, from)}
                />
              ) : (
                <ul className="library-list">
                  {group.rows.map((row) => (
                    <li key={row.id}>
                      <LibraryRow
                        row={row}
                        onOpen={() => open(row.id)}
                        onHold={() => void hold(row.id, row.pinned)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </Shell>
  )
}
