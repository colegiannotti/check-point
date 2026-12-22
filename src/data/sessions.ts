// Session start/end calls: the session lifecycle rules (src/logic/sessions.ts)
// applied to the database. Reached as repos.sessions.start / end /
// confirmStillPlaying / autoCloseOverdue / reviewAutoClose, next to the standard calls.
//
// Each call reads the session max from settings and runs in one transaction,
// so "end the open session, then start the new one" can't be half done.
// repo.ts also refuses any write that would leave two sessions open, so the
// standard create/update/restore calls can't break the rule either.

import {
  confirmStillPlaying,
  endSession,
  planAutoClose,
  planSessionStart,
  type Id,
  type Session,
  type Timestamp,
} from '../logic'
import { DataIntegrityError, RecordNotFoundError } from './errors'
import type { Repo } from './repo'
import type { SettingsRepo } from './settings'

export interface SessionCommands {
  /**
   * Start a session on a playthrough now; ends any open session first. Returns
   * the new session. With clockMinutes, also saves that in-game clock reading
   * on it, taken at the session's start time; without, there's no reading.
   */
  start(playthroughId: Id, options?: { clockMinutes?: number }): Promise<Session>
  /**
   * End an open session (End Session), at `endedAt` or else now. If its
   * auto-close deadline had passed by then, it gets the auto-close end time and
   * flag instead. With clockMinutes, also saves that in-game clock reading on
   * it, taken at the session's end time. A future endedAt is refused. With
   * unchecked, the end time still waits to be checked (reviewAutoClose).
   */
  end(id: Id, options?: { endedAt?: Timestamp; clockMinutes?: number; unchecked?: boolean }): Promise<Session>
  /** "Yes, still playing": the next prompt comes due one session max from now. */
  confirmStillPlaying(id: Id): Promise<Session>
  /**
   * The app-open check: closes every open session past its auto-close deadline
   * (end time = auto-close end time, autoClosed flag) and returns the sessions
   * it closed, so the UI can show the auto-close prompt. [] = nothing to do.
   */
  autoCloseOverdue(): Promise<Session[]>
  /**
   * I checked an auto-closed (or unchecked) session: keeps its end time, or saves `endedAt`
   * instead, and clears the autoClosed flag so it stops asking. With
   * clockMinutes, also saves that in-game clock reading at the end time.
   */
  reviewAutoClose(id: Id, options?: { endedAt?: Timestamp; clockMinutes?: number }): Promise<Session>
}

interface Deps {
  sessions: Repo<'sessions'>
  clockReadings: Repo<'clockReadings'>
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

function checkClockMinutes(clockMinutes: number | undefined): void {
  if (clockMinutes !== undefined && !(Number.isInteger(clockMinutes) && clockMinutes >= 0)) {
    throw new DataIntegrityError(`sessions: clock reading must be whole minutes, 0 or more, not ${clockMinutes}`)
  }
}

export function createSessionCommands({ sessions, clockReadings, settings, now, inTransaction }: Deps): SessionCommands {
  async function getLive(id: Id): Promise<Session> {
    const session = await sessions.get(id)
    if (!session) throw new RecordNotFoundError('sessions', id)
    return session
  }

  /** Refuses an end time in the future. Written this way round so an unreadable time (NaN) is refused too. */
  function checkEndTime(endedAt: Timestamp | undefined, time: Timestamp): void {
    if (endedAt !== undefined && !(Date.parse(endedAt) <= Date.parse(time))) {
      throw new DataIntegrityError(`sessions: end time ${endedAt} isn't a time up to now (${time})`)
    }
  }

  /** Same time as the end, so none of this session counts again on top of the reading. */
  async function addEndReading({ id, playthroughId }: Session, takenAt: Timestamp, clockMinutes: number | undefined) {
    if (clockMinutes === undefined) return
    await clockReadings.create({
      playthroughId,
      sessionId: id,
      inGameMinutes: clockMinutes,
      takenAt,
      source: 'sessionEnd',
    })
  }

  return {
    start(playthroughId, { clockMinutes } = {}) {
      return inTransaction(async () => {
        checkClockMinutes(clockMinutes)
        const { sessionMaxMinutes } = await settings.get()
        const all = await sessions.list()
        const plan = rule(() => planSessionStart(all, now(), sessionMaxMinutes))
        for (const { id, ...end } of plan.toEnd) await sessions.update(id, end)
        const session = await sessions.create({ playthroughId, ...plan.newSession })
        if (clockMinutes !== undefined) {
          // Same time as the start: playtime adds session time after the reading,
          // so any difference would be counted wrong.
          await clockReadings.create({
            playthroughId,
            sessionId: session.id,
            inGameMinutes: clockMinutes,
            takenAt: session.startedAt,
            source: 'sessionStart',
          })
        }
        return session
      })
    },

    end(id, { endedAt, clockMinutes, unchecked = false } = {}) {
      return inTransaction(async () => {
        checkClockMinutes(clockMinutes)
        const time = now()
        checkEndTime(endedAt, time)
        const { sessionMaxMinutes } = await settings.get()
        const session = await getLive(id)
        const end = rule(() => endSession(session, endedAt ?? time, sessionMaxMinutes))
        const ended = await sessions.update(id, { ...end, autoClosed: end.autoClosed || unchecked })
        await addEndReading(session, end.endedAt, clockMinutes)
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

    reviewAutoClose(id, { endedAt, clockMinutes } = {}) {
      return inTransaction(async () => {
        checkClockMinutes(clockMinutes)
        checkEndTime(endedAt, now())
        const session = await getLive(id)
        if (!session.autoClosed || session.endedAt === null) {
          throw new DataIntegrityError(`sessions: ${id} isn't an auto-closed session waiting to be checked`)
        }
        const end = endedAt ?? session.endedAt
        const saved = await sessions.update(id, { endedAt: end, autoClosed: false })
        await addEndReading(session, end, clockMinutes)
        return saved
      })
    },
  }
}
