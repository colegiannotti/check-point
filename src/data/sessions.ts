// Session start/end calls: the session lifecycle rules (src/logic/sessions.ts)
// applied to the database. Reached as repos.sessions.start / end /
// confirmStillPlaying / autoCloseOverdue, for the question about a forgotten
// session reviewAutoClose / postpone / markUntimed / undoUntimed, and for the screens after
// Start and End, addStartClock / finish / undoFinish / reopen.
//
// Each call reads the session max from settings and runs in one transaction,
// so "end the open session, then start the new one" can't be half done.
// repo.ts also refuses any write that would leave two sessions open, so the
// standard create/update/restore calls can't break the rule either.

import {
  cleanEntryText,
  confirmStillPlaying,
  endSession,
  planAutoClose,
  planSessionStart,
  type ClockReading,
  type Id,
  type LogEntry,
  type Session,
  type SessionEndState,
  type StopChanges,
  type Timestamp,
} from '../logic'
import type { ClockOptions, ClockReadingsRepo } from './clockReadings'
import { DataIntegrityError, RecordNotFoundError } from './errors'
import type { Repo } from './repo'
import type { SettingsRepo } from './settings'

/** What the stop screen's Done saved, for its Undo. */
export interface FinishedStop {
  sessionId: Id
  /** The end time before Done. */
  endedAt: Timestamp
  /** Whether that end time was known. */
  endState: SessionEndState
  noteId: Id | null
  readingId: Id | null
}

/** What Not sure changed, for its Undo. */
export interface UntimedSession {
  sessionId: Id
  endState: SessionEndState
  readingId: Id | null
}

/** Every call that takes a clock time refuses a doubtful one unless clockConfirmed (clockReadings.ts). */
export interface SessionCommands {
  /**
   * Start a session on a playthrough now; ends any open session first. Returns
   * the new session. With clockMinutes, also saves that in-game clock reading
   * on it, taken at the session's start time; without, there's no reading.
   */
  start(playthroughId: Id, options?: { clockMinutes?: number } & ClockOptions): Promise<Session>
  /**
   * End an open session (End Session), at `endedAt` or else now. If its
   * auto-close deadline had passed by then, it gets the auto-close end time and
   * endState 'unchecked' instead. With clockMinutes, also saves that in-game clock reading on
   * it, taken at the session's end time. A future endedAt is refused. With
   * unchecked, the end time still waits to be checked (reviewAutoClose).
   */
  end(id: Id, options?: { endedAt?: Timestamp; clockMinutes?: number; unchecked?: boolean } & ClockOptions): Promise<Session>
  /** "Yes, still playing": the next prompt comes due one session max from now. */
  confirmStillPlaying(id: Id): Promise<Session>
  /**
   * The app-open check: closes every open session past its auto-close deadline
   * (end time = auto-close end time, endState 'unchecked') and returns the sessions
   * it closed, so the UI can show the auto-close prompt. [] = nothing to do.
   */
  autoCloseOverdue(): Promise<Session[]>
  /**
   * I know when an unchecked session (or one put off with Later) ended: keeps
   * its end time, or saves `endedAt` instead, and it stops asking. With
   * clockMinutes, also saves that in-game clock reading at the end time.
   */
  reviewAutoClose(id: Id, options?: { endedAt?: Timestamp; clockMinutes?: number } & ClockOptions): Promise<Session>
  /** Later: no more pop-ups about this session; Home's row asks instead. */
  postpone(id: Id): Promise<Session>
  /**
   * Not sure: the session is kept, its length stays unknown and adds no
   * playtime. With clockMinutes, saves that in-game clock reading, taken at the
   * guessed end time, which makes the total right anyway.
   */
  markUntimed(id: Id, options?: { clockMinutes?: number } & ClockOptions): Promise<UntimedSession>
  /** Takes markUntimed back: the session waits for an answer as it did before. */
  undoUntimed(untimed: UntimedSession): Promise<void>
  /** The in-game clock when this session started, answered just after Start. */
  addStartClock(id: Id, clockMinutes: number, options?: ClockOptions): Promise<ClockReading>
  /**
   * The stop screen's Done, on a session that has ended: its next-session note,
   * a clock time at the end time, and a new end time if the clock's length was
   * chosen. All or nothing. Only what's given is written.
   */
  finish(id: Id, changes: StopChanges & ClockOptions): Promise<FinishedStop>
  /** Takes back what finish saved. The session stays ended. */
  undoFinish(finished: FinishedStop): Promise<void>
  /** Undo on End: the session runs on. Refused while another one is running. */
  reopen(id: Id): Promise<Session>
}

interface Deps {
  sessions: Repo<'sessions'>
  playthroughs: Repo<'playthroughs'>
  clockReadings: ClockReadingsRepo
  logEntries: Repo<'logEntries'>
  settings: SettingsRepo
  now: () => Timestamp
  inTransaction: <R>(fn: () => Promise<R>) => Promise<R>
}

/** Run a lifecycle rule; its refusal (plain Error) becomes a DataIntegrityError like every other data-layer refusal. */
function rule<R>(fn: () => R): R {
  try {
    return fn()
  } catch (error) {
    throw new DataIntegrityError(`sessions: ${(error as Error).message}`)
  }
}

export function createSessionCommands(deps: Deps): SessionCommands {
  const { sessions, playthroughs, clockReadings, logEntries, settings, now, inTransaction } = deps

  async function getLive(id: Id): Promise<Session> {
    const session = await sessions.get(id)
    if (!session) throw new RecordNotFoundError('sessions', id)
    return session
  }

  /** An ended session whose end time still waits to be checked. */
  async function getWaiting(id: Id): Promise<Session & { endedAt: Timestamp }> {
    const session = await getLive(id)
    if (session.endedAt === null || (session.endState !== 'unchecked' && session.endState !== 'later')) {
      throw new DataIntegrityError(`sessions: ${id} isn't waiting to be checked`)
    }
    return { ...session, endedAt: session.endedAt }
  }

  /** Refuses an end time in the future. Written this way round so an unreadable time (NaN) is refused too. */
  function checkEndTime(endedAt: Timestamp | undefined, time: Timestamp): void {
    if (endedAt !== undefined && !(Date.parse(endedAt) <= Date.parse(time))) {
      throw new DataIntegrityError(`sessions: end time ${endedAt} isn't a time up to now (${time})`)
    }
  }

  /** Same time as the end, so none of this session counts again on top of the reading. */
  async function addEndReading(
    { id, playthroughId }: Session,
    takenAt: Timestamp,
    clockMinutes: number | undefined,
    options: ClockOptions & { readAt: Timestamp },
  ) {
    if (clockMinutes === undefined) return null
    return clockReadings.record(
      { playthroughId, sessionId: id, inGameMinutes: clockMinutes, takenAt, source: 'sessionEnd' },
      options,
    )
  }

  return {
    start(playthroughId, { clockMinutes, clockConfirmed } = {}) {
      return inTransaction(async () => {
        const { sessionMaxMinutes } = await settings.get()
        const all = await sessions.list()
        const plan = rule(() => planSessionStart(all, now(), sessionMaxMinutes))
        for (const { id, ...end } of plan.toEnd) await sessions.update(id, end)
        const session = await sessions.create({ playthroughId, ...plan.newSession })
        if (clockMinutes !== undefined) {
          // Same time as the start: playtime adds session time after the reading,
          // so any difference would be counted wrong.
          await clockReadings.record(
            {
              playthroughId,
              sessionId: session.id,
              inGameMinutes: clockMinutes,
              takenAt: session.startedAt,
              source: 'sessionStart',
            },
            { clockConfirmed },
          )
        }
        return session
      })
    },

    end(id, { endedAt, clockMinutes, clockConfirmed, unchecked = false } = {}) {
      return inTransaction(async () => {
        const time = now()
        checkEndTime(endedAt, time)
        const { sessionMaxMinutes } = await settings.get()
        const session = await getLive(id)
        const end = rule(() => endSession(session, endedAt ?? time, sessionMaxMinutes))
        const ended = await sessions.update(id, { ...end, ...(unchecked && { endState: 'unchecked' }) })
        await addEndReading(session, end.endedAt, clockMinutes, { clockConfirmed, readAt: time })
        return ended
      })
    },

    confirmStillPlaying(id) {
      return inTransaction(async () => {
        const { sessionMaxMinutes } = await settings.get()
        const session = await getLive(id)
        const stillPlayingAt = rule(() => confirmStillPlaying(session, now(), sessionMaxMinutes))
        return sessions.update(id, { stillPlayingAt })
      })
    },

    autoCloseOverdue() {
      return inTransaction(async () => {
        const { sessionMaxMinutes } = await settings.get()
        const plan = planAutoClose(await sessions.list(), now(), sessionMaxMinutes)
        const closed: Session[] = []
        for (const { id, ...end } of plan) closed.push(await sessions.update(id, end))
        return closed
      })
    },

    reviewAutoClose(id, { endedAt, clockMinutes, clockConfirmed } = {}) {
      return inTransaction(async () => {
        const time = now()
        checkEndTime(endedAt, time)
        const session = await getWaiting(id)
        const end = endedAt ?? session.endedAt
        const saved = await sessions.update(id, { endedAt: end, endState: 'known' })
        // I read the clock now, though it counts from the end time.
        await addEndReading(session, end, clockMinutes, { clockConfirmed, readAt: time })
        return saved
      })
    },

    postpone(id) {
      return inTransaction(async () => {
        await getWaiting(id)
        return sessions.update(id, { endState: 'later' })
      })
    },

    markUntimed(id, { clockMinutes, clockConfirmed } = {}) {
      return inTransaction(async () => {
        const session = await getWaiting(id)
        await sessions.update(id, { endState: 'untimed' })
        const reading = await addEndReading(session, session.endedAt, clockMinutes, { clockConfirmed, readAt: now() })
        return { sessionId: id, endState: session.endState, readingId: reading?.id ?? null }
      })
    },

    undoUntimed({ sessionId, endState, readingId }) {
      return inTransaction(async () => {
        if (readingId !== null) await clockReadings.softDelete(readingId)
        await sessions.update(sessionId, { endState })
      })
    },

    addStartClock(id, clockMinutes, { clockConfirmed } = {}) {
      return inTransaction(async () => {
        const { playthroughId, startedAt } = await getLive(id)
        // Same time as the start, as in start().
        return clockReadings.record(
          { playthroughId, sessionId: id, inGameMinutes: clockMinutes, takenAt: startedAt, source: 'sessionStart' },
          { clockConfirmed, readAt: now() },
        )
      })
    },

    finish(id, { note, clockMinutes, endedAt, clockConfirmed }) {
      return inTransaction(async () => {
        const time = now()
        checkEndTime(endedAt, time)
        const session = await getLive(id)
        if (session.endedAt === null) throw new DataIntegrityError(`sessions: ${id} hasn't ended`)
        const end = endedAt ?? session.endedAt
        // A length I chose is an answer, also for a session still waiting for one.
        if (end !== session.endedAt) await sessions.update(id, { endedAt: end, endState: 'known' })
        // Judged as the stop screen did: by the time the session ended.
        const reading = await addEndReading(session, end, clockMinutes, { clockConfirmed, readAt: session.endedAt })

        let entry: LogEntry | null = null
        if (note !== undefined) {
          const playthrough = await playthroughs.get(session.playthroughId)
          if (!playthrough) throw new RecordNotFoundError('playthroughs', session.playthroughId)
          entry = await logEntries.create({
            gameId: playthrough.gameId,
            playthroughId: playthrough.id,
            // Written after the end, so logEntries.add would find no running session.
            sessionId: id,
            loggedAt: note.startedAt < time ? note.startedAt : time,
            text: rule(() => cleanEntryText(note.text)),
            type: 'nextSessionNote',
            doneAt: null,
          })
        }
        return {
          sessionId: id,
          endedAt: session.endedAt,
          endState: session.endState,
          noteId: entry?.id ?? null,
          readingId: reading?.id ?? null,
        }
      })
    },

    undoFinish({ sessionId, endedAt, endState, noteId, readingId }) {
      return inTransaction(async () => {
        if (noteId !== null) await logEntries.softDelete(noteId)
        if (readingId !== null) await clockReadings.softDelete(readingId)
        if ((await getLive(sessionId)).endedAt !== endedAt) await sessions.update(sessionId, { endedAt, endState })
      })
    },

    reopen: (id) => sessions.update(id, { endedAt: null, endState: 'known' }),
  }
}
