import { useState } from 'react'
import { getAppData } from '../../data'
import { homeDashboard, homeEmptyState, routeHash, type Id } from '../../logic'
import { useLiveData } from '../useLiveData'
import { Shell } from '../Shell'
import { DashboardCard } from './DashboardCard'
import { EmptyHomeCard } from './EmptyHomeCard'
import './screens.css'

// Home: the current game's dashboard (P2.3), or the empty state when no game
// is current (P2.4). The quick-action row (P2.5) comes next; until then New
// Entry is the one button.
export function HomeScreen() {
  const { repos } = getAppData()
  // Reads every table the Home rules need; any write to them (a new entry, a
  // session ending, Start playing, an Undo) re-runs this and re-renders Home.
  const home = useLiveData(async () => {
    const [games, playthroughs, sessions, entries, clockReadings, settings] = await Promise.all([
      repos.games.list(),
      repos.playthroughs.list(),
      repos.sessions.list(),
      repos.logEntries.list(),
      repos.clockReadings.list(),
      repos.settings.get(),
    ])
    const input = { games, playthroughs, sessions, entries, clockReadings, pinnedGameId: settings.pinnedGameId }
    const dashboard = homeDashboard(input, new Date().toISOString())
    return dashboard !== null
      ? ({ kind: 'dashboard', dashboard } as const)
      : ({ kind: 'empty', empty: homeEmptyState(games) } as const)
  }, [repos])

  // Start playing saves, then the live query above swaps in the dashboard.
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  async function startPlaying(gameId: Id) {
    setStarting(true)
    setStartError(null)
    try {
      await repos.games.startPlaying(gameId)
    } catch (error) {
      setStartError(`Couldn't start playing: ${(error as Error).message}`)
    } finally {
      setStarting(false)
    }
  }

  return (
    <Shell>
      {home === undefined ? (
        <p className="muted">Loading…</p>
      ) : home.kind === 'dashboard' ? (
        <DashboardCard dashboard={home.dashboard} />
      ) : (
        <EmptyHomeCard
          state={home.empty}
          onStartPlaying={(id) => void startPlaying(id)}
          busy={starting}
          error={startError}
        />
      )}
      <a className="btn-primary" href={routeHash({ screen: 'entry' })}>
        New Entry
      </a>
    </Shell>
  )
}
