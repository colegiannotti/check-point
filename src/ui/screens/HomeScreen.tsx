import { useState } from 'react'
import { getAppData } from '../../data'
import { currentGameId, homeDashboard, homeEmptyState, quickActions, type Id, type SessionAction } from '../../logic'
import { useLiveData } from '../useLiveData'
import { Shell } from '../Shell'
import { DashboardCard } from './DashboardCard'
import { EmptyHomeCard } from './EmptyHomeCard'
import { QuickActionRow } from './QuickActionRow'
import './screens.css'

// Home: the current game's dashboard (P2.3), or the empty state when no game
// is current (P2.4), with the quick-action row (P2.5) in the shell's bottom
// bar so it stays on screen while the card scrolls (P2.14).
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
    const now = new Date().toISOString()
    const dashboard = homeDashboard(input, now)
    const actions = quickActions(
      { currentGameId: currentGameId(input), playthroughs, sessions, sessionMaxMinutes: settings.sessionMaxMinutes },
      now,
    )
    return dashboard !== null
      ? ({ kind: 'dashboard', dashboard, actions } as const)
      : ({ kind: 'empty', empty: homeEmptyState(games), actions } as const)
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

  // Start/End session saves, then the live query swaps the button over.
  // (P2.8 adds the clock prompt before Start; P2.9 the optional reading on End.)
  const [sessionBusy, setSessionBusy] = useState(false)
  const [sessionError, setSessionError] = useState<string | null>(null)
  async function toggleSession(action: SessionAction) {
    if (action.kind === 'unavailable') return
    setSessionBusy(true)
    setSessionError(null)
    try {
      if (action.kind === 'start') await repos.sessions.start(action.playthroughId)
      else await repos.sessions.end(action.sessionId)
    } catch (error) {
      const verb = action.kind === 'start' ? 'start' : 'end'
      setSessionError(`Couldn't ${verb} the session: ${(error as Error).message}`)
    } finally {
      setSessionBusy(false)
    }
  }

  return (
    <Shell
      bottomBar={
        home && (
          <QuickActionRow
            actions={home.actions}
            onSession={() => void toggleSession(home.actions.session)}
            busy={sessionBusy}
            error={sessionError}
          />
        )
      }
    >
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
    </Shell>
  )
}
