// The settings repo: read and save the one Settings record (id = SETTINGS_ID).
//
// Unlike the other tables there is no create, list or delete: there is only
// ever one record, and it always exists from the caller's point of view.
// - get() on a fresh install returns the defaults without writing anything.
// - The first update() creates the record (current defaults + the change);
//   later ones change it in place.
// - Fields missing from an older stored record come back as their default.

import {
  SETTINGS_ID,
  canPin,
  sessionMaxProblem,
  settingsProblems,
  withDefaults,
  type Settings,
  type SettingsValues,
  type Timestamp,
} from '../logic'
import type { CheckpointDB } from './db'
import { DataIntegrityError, SessionLimitError } from './errors'

export interface SettingsRepo {
  /** Current settings, with defaults for anything not saved. Never writes. */
  get(): Promise<SettingsValues>
  /** Save some settings; returns the full settings after the change. */
  update(changes: Partial<SettingsValues>): Promise<SettingsValues>
}

const EDITABLE_FIELDS: readonly string[] = ['sessionMaxMinutes', 'pinnedGameId', 'loggingStyle', 'weeklyDay', 'weeklyCheckedAt'] satisfies (keyof SettingsValues)[]

export function createSettingsRepo(db: CheckpointDB, now: () => Timestamp): SettingsRepo {
  return {
    async get() {
      return withDefaults(await db.settings.get(SETTINGS_ID))
    },

    update(changes) {
      // Games and sessions are in the transaction so the checks and the write see the same data.
      return db.transaction('rw', db.settings, db.games, db.sessions, async () => {
        for (const key of Object.keys(changes)) {
          if (!EDITABLE_FIELDS.includes(key)) {
            throw new DataIntegrityError(`settings: ${key} isn't an editable setting`)
          }
        }
        const problems = settingsProblems(changes)
        if (problems.length > 0) throw new DataIntegrityError(`settings: ${problems.join('; ')}`)

        const existing = await db.settings.get(SETTINGS_ID)
        const current = withDefaults(existing)

        // A new pin must point at a live game that hasn't ended. An unchanged pin is left alone even
        // if its game was deleted since (the current-game rule ignores it), so
        // changing another setting never fails because of an old pin.
        const pin = changes.pinnedGameId
        if (pin !== undefined && pin !== null && pin !== current.pinnedGameId) {
          const game = await db.games.get(pin)
          if (!game || game.deletedAt !== null) {
            throw new DataIntegrityError(`settings.pinnedGameId: games ${pin} doesn't exist or is deleted`)
          }
          if (!canPin(game)) {
            throw new DataIntegrityError(`settings.pinnedGameId: "${game.title}" has ended, so it can't be pinned`)
          }
        }

        const stamp = now()
        const max = changes.sessionMaxMinutes
        if (max !== undefined && max !== current.sessionMaxMinutes) {
          const problem = sessionMaxProblem(await db.sessions.toArray(), max, stamp)
          if (problem !== null) throw new SessionLimitError(problem)
        }

        const record: Settings = {
          ...existing, // keeps any field this version doesn't know about
          ...current,
          ...changes,
          id: SETTINGS_ID,
          createdAt: existing?.createdAt ?? stamp,
          updatedAt: stamp,
          deletedAt: null,
        }
        await db.settings.put(record)
        return withDefaults(record)
      })
    },
  }
}
