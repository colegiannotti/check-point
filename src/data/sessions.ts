// Session start/end calls: the session lifecycle rules (src/logic/sessions.ts)
// applied to the database. Reached as repos.sessions.start / end /
// confirmStillPlaying / autoCloseOverdue, next to the standard calls.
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
   * End an open session now (End Session). If its auto-close deadline already
   * passed, it gets the auto-close end time and flag instead.
   */
  end(id: Id): Promise<Session>
  /** "Yes, still playing": the next prompt comes due one session max from now. */
  confirmStillPlaying(id: Id): Promise<Session>
  /**
   * The app-open check: closes every open session past its auto-close deadline
   * (end time = auto-close end time, autoClosed flag) and returns the sessions
   * it closed, so the UI can show the auto-close prompt. [] = nothing to do.
   */
  autoCloseOverdue(): Promise<Session[]>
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

export function createSessionCommands({ sessions, clockReadings, settings, now, inTransaction }: Deps): SessionCommands {
  async function getLive(id: Id): Promise<Session> {
    const session = await sessions.get(id)
    if (!session) throw new RecordNotFoundError('sessions', id)
    return session
  }

  return {
    start(playthroughId, { clockMinutes } = {}) {
      return inTransaction(async () => {
        if (clockMinutes !== undefined && !(Number.isInteger(clockMinutes) && clockMinutes >= 0)) {
          throw new DataIntegrityError(`sessions: clock reading must be whole minutes, 0 or more, not ${clockMinutes}`)
        }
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

    end(id) {
      return inTransaction(async () => {
        const { sessionMaxMinutes } = await settings.get()
        const session = await getLive(id)
        return sessions.update(id, rule(() => endSession(session, now(), sessionMaxMinutes)))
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
  }
}
