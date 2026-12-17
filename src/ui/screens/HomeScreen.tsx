import { getAppData } from '../../data'
import { homeDashboard, routeHash } from '../../logic'
import { useLiveData } from '../useLiveData'
import { Shell } from '../Shell'
import { DashboardCard } from './DashboardCard'
import './screens.css'

// Home: the current game's dashboard (P2.3). The empty state (P2.4) and the
// quick-action row (P2.5) come next; until then New Entry is the one button.
export function HomeScreen() {
  const { repos } = getAppData()
  // Reads every table the dashboard rules need; any write to them (a new
  // entry, a session ending, an Undo) re-runs this and re-renders Home.
  const dashboard = useLiveData(async () => {
    const [games, playthroughs, sessions, entries, clockReadings, settings] = await Promise.all([
      repos.games.list(),
      repos.playthroughs.list(),
      repos.sessions.list(),
      repos.logEntries.list(),
      repos.clockReadings.list(),
      repos.settings.get(),
    ])
    const input = { games, playthroughs, sessions, entries, clockReadings, pinnedGameId: settings.pinnedGameId }
    return homeDashboard(input, new Date().toISOString())
  }, [repos])

  return (
    <Shell>
      {dashboard === undefined ? (
        <p className="muted">Loading…</p>
      ) : dashboard === null ? (
        <section className="hero-card">
          <div className="hero-body">
            <p className="eyebrow">Now playing</p>
            <h2 className="hero-title">No current game</h2>
          </div>
        </section>
      ) : (
        <DashboardCard dashboard={dashboard} />
      )}
      <a className="btn-primary" href={routeHash({ screen: 'entry' })}>
        New Entry
      </a>
    </Shell>
  )
}
