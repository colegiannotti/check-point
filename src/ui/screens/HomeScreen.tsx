import { useState } from 'react'
import { getAppData } from '../../data'
import { asksStartClock, asksToContinue, currentGameId, homeDashboard, homeEmptyState, liveSession, openSessions, quickActions, routeHash, waitingCheckpoints, waitingNote, waitingSessions, waitingStops, weeklyRow, type Id, type Resume, type SessionAction } from '../../logic'
import { appAutoBackup } from '../autoBackup'
import { useLiveData } from '../useLiveData'
import { useCheckpointDrafts, useNewDraft, useStopDrafts, useWeeklyDraft } from '../useDrafts'
import { useMinuteNow } from '../useMinuteNow'
import { Sheet } from '../Sheet'
import { Shell } from '../Shell'
import { useTapGuard } from '../useTapGuard'
import { useToast } from '../useToast'
import { useOpenWaitingSession } from '../useWaitingSession'
import { AutoBackupRow } from './AutoBackupRow'
import { DashboardCard } from './DashboardCard'
import { EmptyHomeCard } from './EmptyHomeCard'
import { ForgottenRow } from './ForgottenRow'
import { loadHomeRecords, type HomeRecords } from './loadHomeRecords'
import { QuickActionRow } from './QuickActionRow'
import { ResumeQuestion } from './ResumeQuestion'
import { SessionStrip } from './SessionStrip'
import { UnsavedNote } from './UnsavedNote'
import { UpdateRow } from './UpdateRow'
import { WeeklyRow } from './WeeklyRow'
import './screens.css'

const UNSAVED_LABEL = { note: 'Unsaved note', clock: 'Unsaved clock time', length: 'Unsaved play time' }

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
  const stopDrafts = useStopDrafts()
  const stops = data ? waitingStops(stopDrafts, data.records) : []
  const checkpointDrafts = useCheckpointDrafts()
  const checkpoints = data ? waitingCheckpoints(checkpointDrafts, data.records) : []
  const forgotten = data ? waitingSessions(data.records) : []
  const openWaiting = useOpenWaitingSession()
  const now = data && (data.readAt > minuteNow ? data.readAt : minuteNow)
  const weeklyDraft = useWeeklyDraft()
  const weekly = data && weeklyRow(data.records, weeklyDraft, now ?? data.readAt)
  const home = data && homeView(data.records, now ?? data.readAt)

  // Start playing saves, then the live query above swaps in the dashboard.
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  // A queued game I dropped before: which save? (P4a.2)
  const [askingId, setAskingId] = useState<Id | null>(null)
  const asking = data?.records.games.find((g) => g.id === askingId)
  async function startPlaying(gameId: Id, resume?: Resume) {
    setStartError(null)
    const game = data?.records.games.find((g) => g.id === gameId)
    if (resume === undefined && data && game && asksToContinue(game, data.records.playthroughs)) {
      setAskingId(gameId)
      return
    }
    setStarting(true)
    try {
      await repos.games.startPlaying(gameId, resume)
      setAskingId(null)
    } catch (error) {
      setStartError(`Couldn't start playing: ${(error as Error).message}`)
    } finally {
      setStarting(false)
    }
  }

  const showToast = useToast()
  const guard = useTapGuard()
  const [sessionBusy, setSessionBusy] = useState(false)
  const [sessionError, setSessionError] = useState<string | null>(null)

  // Start and End save on the tap (P2.16), with Undo. The guard drops the second
  // tap of a double tap, which would hit End right after Start.
  async function tapSession(action: SessionAction, records: HomeRecords) {
    if (action.kind === 'unavailable' || guard.isStray()) return
    if (action.kind === 'checkpoint') {
      window.location.hash = routeHash({ screen: 'checkpoint', playthroughId: action.playthroughId })
      return
    }
    if (action.kind === 'weekly') {
      window.location.hash = routeHash({ screen: 'weekly' })
      return
    }
    setSessionBusy(true)
    setSessionError(null)
    try {
      if (action.kind === 'start') await startSession(action.playthroughId, records)
      else await endSession(action.sessionId)
    } catch (error) {
      setSessionError(`Couldn't ${action.kind} the session: ${(error as Error).message}`)
    } finally {
      guard.arm()
      setSessionBusy(false)
    }
  }

  async function startSession(playthroughId: Id, records: HomeRecords) {
    const session = await repos.sessions.start(playthroughId)
    if (asksStartClock(playthroughId, records.clockReadings)) {
      window.location.hash = routeHash({ screen: 'startClock', sessionId: session.id })
      return
    }
    showToast({
      message: 'Session started',
      actionLabel: 'Undo',
      onAction: () => {
        repos.sessions.softDelete(session.id).catch((undoError: unknown) => {
          showToast({ message: `Couldn't undo: ${(undoError as Error).message}` })
        })
      },
    })
  }

  async function endSession(sessionId: Id) {
    const session = await repos.sessions.end(sessionId)
    // Tapped too late, it closed by itself first: the pop-up about that comes up instead.
    if (session.endState === 'known') window.location.hash = routeHash({ screen: 'stop', sessionId })
  }

  // The next step is done: off the top, kept as a note (P2.18).
  async function markDone(noteId: Id) {
    const failed = (what: string) => (error: unknown) =>
      showToast({ message: `Couldn't ${what}: ${(error as Error).message}` })
    try {
      await repos.logEntries.setDone(noteId, true)
    } catch (error) {
      failed('mark it done')(error)
      return
    }
    showToast({
      message: 'Marked done',
      actionLabel: 'Undo',
      onAction: () => void repos.logEntries.setDone(noteId, false).catch(failed('undo')),
    })
  }

  return (
    <>
      <div className="screen-layer" inert={asking !== undefined}>
        <Shell
          tab="home"
          bottomBar={
            home && (
              <>
                {home.live && <SessionStrip live={home.live} />}
                <QuickActionRow
                  actions={home.actions}
                  onSession={() => void tapSession(home.actions.session, data.records)}
                  busy={sessionBusy}
                  error={sessionError}
                />
              </>
            )
          }
        >
          {home !== undefined && waiting !== null && (
            <UnsavedNote label="Unsaved note" title={waiting.title} text={waiting.text} href={routeHash({ screen: 'entry' })} />
          )}
          {stops.map((s) => (
            <UnsavedNote
              key={s.sessionId}
              label={UNSAVED_LABEL[s.kind]}
              title={s.title}
              text={s.text}
              href={routeHash({ screen: 'stop', sessionId: s.sessionId })}
            />
          ))}
          {checkpoints.map((c) => (
            <UnsavedNote
              key={c.playthroughId}
              label={UNSAVED_LABEL[c.kind]}
              title={c.title}
              text={c.text}
              href={routeHash({ screen: 'checkpoint', playthroughId: c.playthroughId })}
            />
          ))}
          {weekly && <WeeklyRow state={weekly} />}
          {data !== undefined && forgotten.length > 0 && (
            <ForgottenRow waiting={forgotten} now={data.readAt} onOpen={openWaiting} />
          )}
          {appAutoBackup !== null && now !== undefined && <AutoBackupRow backup={appAutoBackup} now={now} />}
          <UpdateRow />
          {home === undefined ? (
            <p className="muted">Loading…</p>
          ) : home.kind === 'dashboard' ? (
            <DashboardCard dashboard={home.dashboard} onDone={(id) => void markDone(id)} />
          ) : (
            <EmptyHomeCard
              state={home.empty}
              onStartPlaying={(id) => void startPlaying(id)}
              busy={starting}
              error={startError}
            />
          )}
        </Shell>
      </div>
      {asking !== undefined && (
        <Sheet label="Continue your old save?" onClose={() => setAskingId(null)}>
          <ResumeQuestion
            title={asking.title}
            onAnswer={(resume) => void startPlaying(asking.id, resume)}
            onCancel={() => setAskingId(null)}
            busy={starting}
            error={startError}
          />
        </Sheet>
      )}
    </>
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
