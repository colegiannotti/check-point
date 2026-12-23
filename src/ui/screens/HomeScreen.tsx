import { useState } from 'react'
import { getAppData } from '../../data'
import { currentGameId, homeDashboard, homeEmptyState, liveSession, openSessions, quickActions, routeHash, waitingNote, type Id, type SessionAction } from '../../logic'
import { useLiveData } from '../useLiveData'
import { useNewDraft } from '../useDrafts'
import { useMinuteNow } from '../useMinuteNow'
import { Shell } from '../Shell'
import { useToast } from '../useToast'
import { DashboardCard } from './DashboardCard'
import { EmptyHomeCard } from './EmptyHomeCard'
import { loadHomeRecords, type HomeRecords } from './loadHomeRecords'
import { QuickActionRow } from './QuickActionRow'
import { SessionStrip } from './SessionStrip'
import { UnsavedNote } from './UnsavedNote'
import './screens.css'

// Home: the current game's dashboard (P2.3), or the empty state when no game
// is current (P2.4), with the quick-action row (P2.5) in the shell's bottom
// bar so it stays on screen while the card scrolls (P2.14). While a session is
// open, the "Session live" strip sits above the buttons (P2.9).
export function HomeScreen() {
  const { repos } = getAppData()
  // Reads every table the Home rules need; any write to them (a new entry, a
  // session ending, Start playing, an Undo) re-runs this and re-renders Home.
  const data = useLiveData(async () => {
    const records = await loadHomeRecords(repos)
    return { records, readAt: new Date().toISOString() }
  }, [repos])
  // While a session is open, `now` moves on once a minute, so the strip and the
  // playtime count up without re-reading the database.
  const minuteNow = useMinuteNow(data ? (openSessions(data.records.sessions)[0]?.startedAt ?? null) : null)
  const waiting = waitingNote(useNewDraft(), data?.records.games ?? [])
  const home = data && homeView(data.records, data.readAt > minuteNow ? data.readAt : minuteNow)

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
  // Start and End open their clock prompts (P2.8, P2.9), which do the saving.
  const [sessionBusy, setSessionBusy] = useState(false)
  const [sessionError, setSessionError] = useState<string | null>(null)
  function openSessionPrompt(action: SessionAction) {
    if (action.kind === 'unavailable') return
    window.location.hash = routeHash({ screen: action.kind === 'start' ? 'startSession' : 'endSession' })
  }

  // Holding End: ends now, with no clock reading. Undo reopens the session.
  async function quickEnd(action: SessionAction) {
    if (action.kind !== 'end') return
    setSessionBusy(true)
    setSessionError(null)
    try {
      const session = await repos.sessions.end(action.sessionId)
      showToast({
        message: 'Session ended',
        actionLabel: 'Undo',
        onAction: () => {
          repos.sessions.update(session.id, { endedAt: null, autoClosed: false }).catch((undoError: unknown) => {
            showToast({ message: `Couldn't undo: ${(undoError as Error).message}` })
          })
        },
      })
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
          <>
            {home.live && <SessionStrip live={home.live} />}
            <QuickActionRow
              actions={home.actions}
              onSession={() => openSessionPrompt(home.actions.session)}
              onQuickStart={() => void quickStart(home.actions.session)}
              onQuickEnd={() => void quickEnd(home.actions.session)}
              busy={sessionBusy}
              error={sessionError}
            />
          </>
        )
      }
    >
      {home !== undefined && waiting !== null && <UnsavedNote note={waiting} />}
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

/** What Home shows for these records at `now`; the rules are all in src/logic. */
function homeView(records: HomeRecords, now: string) {
  const dashboard = homeDashboard(records, now)
  const actions = quickActions({ ...records, currentGameId: currentGameId(records) }, now)
  const live = liveSession(records, now)
  return dashboard !== null
    ? ({ kind: 'dashboard', dashboard, actions, live } as const)
    : ({ kind: 'empty', empty: homeEmptyState(records.games), actions, live } as const)
}
