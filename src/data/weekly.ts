// Saving a weekly check-in (P2.22). Reached as repos.weekly.save / undo. What it
// asks and when is explained in src/logic/weekly.ts.

import type { Id, Timestamp, WeeklyChanges } from '../logic'
import type { ClockReadingsRepo } from './clockReadings'
import { DataIntegrityError, RecordNotFoundError } from './errors'
import type { Repo } from './repo'
import type { SettingsRepo } from './settings'

/** What a check-in saved, for its Undo. */
export interface SavedWeekly {
  readingIds: Id[]
  /** When the check-in before this one was done. */
  previousCheckedAt: Timestamp | null
}

export interface WeeklyCommands {
  /**
   * Save the clock times and that I checked in. No clock times = I didn't play,
   * or skipped it. All or nothing: a clock time that looks wrong refuses the
   * whole check-in with a ClockDoubtError, unless confirmed.
   */
  save(changes: WeeklyChanges, options?: { confirmed?: boolean }): Promise<SavedWeekly>
  /** Takes back what save saved. */
  undo(saved: SavedWeekly): Promise<void>
}

interface Deps {
  playthroughs: Repo<'playthroughs'>
  clockReadings: ClockReadingsRepo
  settings: SettingsRepo
  now: () => Timestamp
  inTransaction: <R>(fn: () => Promise<R>) => Promise<R>
}

export function createWeeklyCommands({ playthroughs, clockReadings, settings, now, inTransaction }: Deps): WeeklyCommands {
  /** A new save's clock time at the moment I started playing. */
  async function recordStart(playthroughId: Id): Promise<Id> {
    const run = await playthroughs.get(playthroughId)
    if (!run) throw new RecordNotFoundError('playthroughs', playthroughId)
    if (run.startedAt === null) {
      throw new DataIntegrityError(`weekly: nobody knows when playthrough ${playthroughId} started, so it isn't a new save`)
    }
    if ((await clockReadings.listBy('playthroughId', playthroughId)).length > 0) {
      throw new DataIntegrityError(`weekly: playthrough ${playthroughId} has a clock time, so it isn't a new save`)
    }
    const reading = await clockReadings.record({
      playthroughId, sessionId: null, inGameMinutes: 0, takenAt: run.startedAt, source: 'weekly',
    })
    return reading.id
  }

  return {
    save({ readAt, clocks }, { confirmed = false } = {}) {
      return inTransaction(async () => {
        const time = now()
        // Written this way round so an unreadable time (NaN) is refused too.
        if (!(Date.parse(readAt) <= Date.parse(time))) {
          throw new DataIntegrityError(`weekly: ${readAt} isn't a time up to now (${time})`)
        }
        const { weeklyCheckedAt: previousCheckedAt } = await settings.get()
        const readingIds: Id[] = []
        for (const { playthroughId, minutes, newSave } of clocks) {
          if (newSave) readingIds.push(await recordStart(playthroughId))
          const reading = await clockReadings.record(
            { playthroughId, sessionId: null, inGameMinutes: minutes, takenAt: readAt, source: 'weekly' },
            { clockConfirmed: confirmed },
          )
          readingIds.push(reading.id)
        }
        await settings.update({ weeklyCheckedAt: time })
        return { readingIds, previousCheckedAt }
      })
    },

    undo({ readingIds, previousCheckedAt }) {
      return inTransaction(async () => {
        for (const id of readingIds) await clockReadings.softDelete(id)
        await settings.update({ weeklyCheckedAt: previousCheckedAt })
      })
    },
  }
}
