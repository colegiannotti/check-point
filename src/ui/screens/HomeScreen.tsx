import { useState } from 'react'
import { getAppData } from '../../data'
import { currentGameId, homeDashboard, homeEmptyState, quickActions, routeHash, type Id, type SessionAction } from '../../logic'
import { useLiveData } from '../useLiveData'
import { Shell } from '../Shell'
import { useToast } from '../useToast'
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

  const showToast = useToast()
  // Start opens the clock prompt (P2.8), which does the starting. End saves here,
  // then the live query swaps the button over. (P2.9 adds the reading on End.)
  const [sessionBusy, setSessionBusy] = useState(false)
  const [sessionError, setSessionError] = useState<string | null>(null)
  async function toggleSession(action: SessionAction) {
    if (action.kind === 'unavailable') return
    if (action.kind === 'start') {
      window.location.hash = routeHash({ screen: 'startSession' })
      return
    }
    setSessionBusy(true)
    setSessionError(null)
    try {
      await repos.sessions.end(action.sessionId)
    } catch (error) {
      setSessionError(`Couldn't end the session: ${(error as Error).message}`)
    } finally {
      setSessionBusy(false)
    }
  }

  // Holding Start: starts now, with no clock reading. The estimate isn't saved
  // as one, because nobody has looked at it. Undo, since a hold can be a slip.
  async function quickStart(action: SessionAction) {
    if (action.kind !== 'start') return
    setSessionBusy(true)
    setSessionError(null)
    try {
      const session = await repos.sessions.start(action.playthroughId)
      showToast({
        message: 'Session started',
        actionLabel: 'Undo',
        onAction: () => {
          repos.sessions.softDelete(session.id).catch((undoError: unknown) => {
            showToast({ message: `Couldn't undo: ${(undoError as Error).message}` })
          })
        },
      })
    } catch (error) {
      setSessionError(`Couldn't start the session: ${(error as Error).message}`)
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
            onQuickStart={() => void quickStart(home.actions.session)}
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
