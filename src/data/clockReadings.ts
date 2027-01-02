// The only ways to save an in-game clock time: repos.clockReadings.record for a
// new one (P2.20) and edit for a saved one (P4a.6).
//
// Like a C# property with a private setter: the standard create and update
// aren't available for clock readings, so nothing can save one unchecked. The
// rule itself is src/logic/clockRule.ts; this runs it against what's stored, in
// the same transaction as the write.

import {
  clockDoubt, clockDoubtText, hasFreeDate, isClockMinutes, lastClockTime, nextClockTime,
  type ClockReading, type ClockTimeChanges, type Id, type Timestamp,
} from '../logic'
import { ClockDoubtError, DataIntegrityError, RecordNotFoundError } from './errors'
import type { NewRecord, Repo } from './repo'

export interface ClockOptions {
  /** I was shown why the clock time looks wrong and saved it anyway. */
  clockConfirmed?: boolean
}

export interface ClockReadingCommands {
  /**
   * Save a clock time. One that looks wrong next to the run's clock time before
   * it, or after it, is refused with a ClockDoubtError, unless clockConfirmed.
   * `readAt` is when I
   * read it off the game, if that isn't its takenAt.
   */
  record(input: NewRecord<'clockReadings'>, options?: ClockOptions & { readAt?: Timestamp }): Promise<ClockReading>
  /**
   * Change a saved one, checked the same way. Its date can change only when it
   * stands on its own (hasFreeDate).
   */
  edit(id: Id, changes: ClockTimeChanges, options?: ClockOptions): Promise<ClockReading>
}

export type ClockReadingsRepo = Omit<Repo<'clockReadings'>, 'create' | 'update'> & ClockReadingCommands

interface Deps {
  clockReadings: Repo<'clockReadings'>
  sessions: Repo<'sessions'>
  playthroughs: Repo<'playthroughs'>
  now: () => Timestamp
  inTransaction: <R>(fn: () => Promise<R>) => Promise<R>
}

export function createClockReadingsRepo({ clockReadings, sessions, playthroughs, now, inTransaction }: Deps): ClockReadingsRepo {
  const { get, list, listBy, softDelete, restore } = clockReadings

  /** Refuses what can't be right, and what looks wrong unless I confirmed it. */
  async function check(
    { id, playthroughId, inGameMinutes: minutes, takenAt }: Pick<ClockReading, 'playthroughId' | 'inGameMinutes' | 'takenAt'> & { id?: Id },
    readAt: Timestamp,
    confirmed: boolean,
  ) {
    if (!isClockMinutes(minutes)) {
      throw new DataIntegrityError(`clockReadings: clock time must be whole minutes, 0 or more, not ${minutes}`)
    }
    // Written this way round so an unreadable time (NaN) is refused too.
    const time = now()
    if (!(Date.parse(takenAt) <= Date.parse(time))) {
      throw new DataIntegrityError(`clockReadings: ${takenAt} isn't a time up to now (${time})`)
    }
    const others = (await listBy('playthroughId', playthroughId)).filter((r) => r.id !== id)
    const found = { last: lastClockTime(others, playthroughId, readAt), next: nextClockTime(others, playthroughId, readAt), readAt, playtime: null }
    if (!confirmed && clockDoubt(found, minutes) !== null) throw new ClockDoubtError(clockDoubtText(found, minutes) ?? '')
  }
  return {
    get,
    list,
    listBy,
    softDelete,
    restore,

    record(input, { clockConfirmed = false, readAt = input.takenAt } = {}) {
      return inTransaction(async () => {
        await check(input, readAt, clockConfirmed)
        return clockReadings.create(input)
      })
    },

    edit(id, { inGameMinutes, takenAt }, { clockConfirmed = false } = {}) {
      return inTransaction(async () => {
        const saved = await get(id)
        if (!saved) throw new RecordNotFoundError('clockReadings', id)
        const edited = { ...saved, inGameMinutes: inGameMinutes ?? saved.inGameMinutes, takenAt: takenAt ?? saved.takenAt }
        if (edited.takenAt !== saved.takenAt) {
          const run = await playthroughs.get(saved.playthroughId)
          const session = saved.sessionId === null ? undefined : await sessions.get(saved.sessionId)
          if (!hasFreeDate(saved, { playthroughs: run ? [run] : [], sessions: session ? [session] : [] })) {
            throw new DataIntegrityError(`clockReadings: the date of ${id} isn't its own to change`)
          }
        }
        await check(edited, edited.takenAt, clockConfirmed)
        return clockReadings.update(id, { inGameMinutes: edited.inGameMinutes, takenAt: edited.takenAt })
      })
    },
  }
}
