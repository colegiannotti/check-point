import { useLayoutEffect, useState } from 'react'
import { getAppData } from '../../data'
import { canPin, libraryMenu, libraryView, routeHash, type Id, type LibraryFilter, type LifecycleStage, type Resume } from '../../logic'
import { startNavigation } from '../navigation'
import { Sheet } from '../Sheet'
import { Shell } from '../Shell'
import { useLiveData } from '../useLiveData'
import { useToast } from '../useToast'
import { GameMenu } from './GameMenu'
import { LibraryRow } from './LibraryRow'
import { QueueList } from './QueueList'
import { ResumeQuestion } from './ResumeQuestion'
import './screens.css'

// All games by stage, with filters and search (P4a.2). Tapping a game opens its
// menu: move it, mark it endless, pin it. Holding a game pins it at once. Up next
// can be dragged into another order (P4a.3, QueueList).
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

  // Back from Edit game, the list is as I left it: same filter, search and place.
  const [kept] = useState(() => startNavigation().keptView() as { filter: LibraryFilter; search: string } | undefined)
  const [filter, setFilter] = useState<LibraryFilter>(kept?.filter ?? 'all')
  const [search, setSearch] = useState(kept?.search ?? '')
  const [open, setOpen] = useState<{ gameId: Id; asking: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const showToast = useToast()

  const loaded = data !== undefined
  useLayoutEffect(() => {
    if (loaded) startNavigation().restoreScroll()
  }, [loaded])

  const view = data && libraryView(data.records, { filter, search }, data.readAt)
  const game = data?.records.games.find((g) => g.id === open?.gameId)

  function show(next: typeof open) {
    setError(null)
    setOpen(next)
  }

  function toastWithUndo(message: string, undo: () => Promise<unknown>) {
    showToast({
      message,
      actionLabel: 'Undo',
      onAction: () => {
        undo().catch((failure: unknown) => showToast({ message: `Couldn't undo: ${(failure as Error).message}` }))
      },
    })
  }

  /** Saves something from the menu. A failure shows there, and the menu stays open. */
  async function save(what: string, action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (failure) {
      setError(`Couldn't ${what}: ${(failure as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const move = (gameId: Id, to: LifecycleStage, label: string, resume?: Resume) =>
    save('move it', async () => {
      const moved = await repos.games.moveTo(gameId, to, resume)
      show(null)
      const ended = moved.endedSession === null ? '' : ', session ended'
      toastWithUndo(`Moved to ${label}${ended}`, () => repos.games.undoMove(moved))
    })

  async function setPin(gameId: Id | null) {
    const { pinnedGameId: before } = await repos.settings.get()
    await repos.settings.update({ pinnedGameId: gameId })
    toastWithUndo(gameId === null ? 'Unpinned' : 'Pinned to Home', () => repos.settings.update({ pinnedGameId: before }))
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
    toastWithUndo(`Now #${to + 1} in Up next`, () => repos.games.placeInQueue(gameId, from))
  }

  const menu = data && game && libraryMenu(game, data.records.playthroughs, data.records.pinnedGameId)
  const sheetOpen = open !== null && game !== undefined && menu !== undefined

  return (
    <>
      <div className="screen-layer" inert={sheetOpen}>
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
                      onOpen={(row) => show({ gameId: row.id, asking: false })}
                      onHold={(row) => void hold(row.id, row.pinned)}
                      onPlace={(row, to, from) => place(row.id, to, from)}
                    />
                  ) : (
                    <ul className="library-list">
                      {group.rows.map((row) => (
                        <li key={row.id}>
                          <LibraryRow
                            row={row}
                            onOpen={() => show({ gameId: row.id, asking: false })}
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
      </div>
      {sheetOpen && (
        <Sheet key={String(open.asking)} label={open.asking ? 'Continue your old save?' : game.title} onClose={() => show(null)}>
          {open.asking ? (
            <ResumeQuestion
              title={game.title}
              onAnswer={(resume) => void move(game.id, 'playing', 'Playing', resume)}
              onCancel={() => show(null)}
              busy={busy}
              error={error}
            />
          ) : (
            <GameMenu
              game={game}
              menu={menu}
              onMove={(to, asks) => {
                if (asks) show({ gameId: game.id, asking: true })
                else void move(game.id, to, menu.moves.find((m) => m.to === to)!.label)
              }}
              onEndless={(endless) => void save('save that', async () => void (await repos.games.update(game.id, { endless })))}
              onPin={(pin) =>
                void save(pin ? 'pin it' : 'unpin it', async () => {
                  await setPin(pin ? game.id : null)
                  show(null)
                })
              }
              onEdit={() => startNavigation().keepScroll({ filter, search })}
              onClose={() => show(null)}
              busy={busy}
              error={error}
            />
          )}
        </Sheet>
      )}
    </>
  )
}
