// The one way to save an in-game clock time (P2.20): repos.clockReadings.record.
//
// Like a C# property with a private setter: the standard create and update
// aren't available for clock readings, so nothing can save one unchecked. The
// rule itself is src/logic/clockRule.ts; this runs it against what's stored, in
// the same transaction as the write.

import { clockDoubt, clockDoubtText, isClockMinutes, lastClockTime, type ClockReading, type Timestamp } from '../logic'
import { ClockDoubtError, DataIntegrityError } from './errors'
import type { NewRecord, Repo } from './repo'

export interface ClockOptions {
  /** I was shown why the clock time looks wrong and saved it anyway. */
  clockConfirmed?: boolean
}

export interface ClockReadingCommands {
  /**
   * Save a clock time. One that looks wrong next to the run's last clock time is
   * refused with a ClockDoubtError, unless clockConfirmed. `readAt` is when I
   * read it off the game, if that isn't its takenAt.
   */
  record(input: NewRecord<'clockReadings'>, options?: ClockOptions & { readAt?: Timestamp }): Promise<ClockReading>
}

export type ClockReadingsRepo = Omit<Repo<'clockReadings'>, 'create' | 'update'> & ClockReadingCommands

interface Deps {
  clockReadings: Repo<'clockReadings'>
  inTransaction: <R>(fn: () => Promise<R>) => Promise<R>
}

export function createClockReadingsRepo({ clockReadings, inTransaction }: Deps): ClockReadingsRepo {
  const { get, list, listBy, softDelete, restore } = clockReadings
  return {
    get,
    list,
    listBy,
    softDelete,
    restore,

    record(input, { clockConfirmed = false, readAt = input.takenAt } = {}) {
      return inTransaction(async () => {
        const { playthroughId, inGameMinutes: minutes } = input
        if (!isClockMinutes(minutes)) {
          throw new DataIntegrityError(`clockReadings: clock time must be whole minutes, 0 or more, not ${minutes}`)
        }
        const last = lastClockTime(await listBy('playthroughId', playthroughId), playthroughId, readAt)
        const check = { last, readAt, playtime: null }
        if (!clockConfirmed && clockDoubt(check, minutes) !== null) {
          throw new ClockDoubtError(clockDoubtText(check, minutes) ?? '')
        }
        return clockReadings.create(input)
      })
    },
  }
}
