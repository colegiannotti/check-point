// Saving a checkpoint: logging a game "Only when I stop" (P2.19). Reached as
// repos.checkpoints.save / undo. What each part becomes is explained in
// src/logic/checkpoint.ts.

import {
  cleanEntryText,
  isPlayedMinutes,
  lengthDoubtText,
  playedSince,
  type CheckpointChanges,
  type Id,
  type Timestamp,
} from '../logic'
import type { ClockReadingsRepo } from './clockReadings'
import { DataIntegrityError, LengthDoubtError, RecordNotFoundError } from './errors'
import type { Repo } from './repo'

/** What a checkpoint saved, for its Undo. */
export interface SavedCheckpoint {
  playthroughId: Id
  noteId: Id | null
  readingId: Id | null
  sessionId: Id | null
}

export interface CheckpointCommands {
  /**
   * Save a note, and a clock time or a length. All or nothing. A number that
   * looks wrong is refused with a ClockDoubtError or LengthDoubtError, unless
   * confirmed: I was shown why and saved it anyway.
   */
  save(playthroughId: Id, changes: CheckpointChanges, options?: { confirmed?: boolean }): Promise<SavedCheckpoint>
  /** Takes back what save saved. */
  undo(saved: SavedCheckpoint): Promise<void>
}

interface Deps {
  playthroughs: Repo<'playthroughs'>
  sessions: Repo<'sessions'>
  clockReadings: ClockReadingsRepo
  logEntries: Repo<'logEntries'>
  now: () => Timestamp
  inTransaction: <R>(fn: () => Promise<R>) => Promise<R>
}

export function createCheckpointCommands(deps: Deps): CheckpointCommands {
  const { playthroughs, sessions, clockReadings, logEntries, now, inTransaction } = deps

  async function savePlayed(playthroughId: Id, played: NonNullable<CheckpointChanges['played']>, confirmed: boolean): Promise<Id> {
    const { minutes, endedAt } = played
    if (!isPlayedMinutes(minutes)) {
      throw new DataIntegrityError(`checkpoints: a length must be whole minutes, at least 1, not ${minutes}`)
    }
    const records = {
      playthroughs: await playthroughs.list(),
      sessions: await sessions.listBy('playthroughId', playthroughId),
      clockReadings: await clockReadings.listBy('playthroughId', playthroughId),
    }
    const doubt = lengthDoubtText(records, playthroughId, played)
    if (doubt !== null && !confirmed) throw new LengthDoubtError(doubt)
    const session = await sessions.create({
      playthroughId, startedAt: playedSince(endedAt, minutes), endedAt, endState: 'known', stillPlayingAt: null,
    })
    return session.id
  }

  return {
    save(playthroughId, { note, clock, played }, { confirmed = false } = {}) {
      return inTransaction(async () => {
        const time = now()
        if (!note && !clock && !played) throw new DataIntegrityError('checkpoints: nothing to save')
        // Written this way round so an unreadable time (NaN) is refused too.
        for (const at of [clock?.readAt, played?.endedAt]) {
          if (at !== undefined && !(Date.parse(at) <= Date.parse(time))) {
            throw new DataIntegrityError(`checkpoints: ${at} isn't a time up to now (${time})`)
          }
        }
        const playthrough = await playthroughs.get(playthroughId)
        if (!playthrough) throw new RecordNotFoundError('playthroughs', playthroughId)

        const sessionId = played ? await savePlayed(playthroughId, played, confirmed) : null
        const reading = clock
          ? await clockReadings.record(
              { playthroughId, sessionId: null, inGameMinutes: clock.minutes, takenAt: clock.readAt, source: 'manual' },
              { clockConfirmed: confirmed },
            )
          : null
        const entry = note
          ? await logEntries.create({
              gameId: playthrough.gameId,
              playthroughId,
              sessionId,
              loggedAt: note.startedAt < time ? note.startedAt : time,
              text: cleanEntryText(note.text),
              type: 'nextSessionNote',
              doneAt: null,
            })
          : null
        return { playthroughId, noteId: entry?.id ?? null, readingId: reading?.id ?? null, sessionId }
      })
    },

    undo({ noteId, readingId, sessionId }) {
      return inTransaction(async () => {
        if (noteId !== null) await logEntries.softDelete(noteId)
        if (readingId !== null) await clockReadings.softDelete(readingId)
        if (sessionId !== null) await sessions.softDelete(sessionId)
      })
    },
  }
}
