// Errors the data-access layer throws, shared by the record repos and the settings repo.

import type { Id } from '../logic'

/** No record with that id (or it's soft-deleted and the call needs a live one). */
export class RecordNotFoundError extends Error {
  constructor(table: string, id: Id) {
    super(`${table}: no live record with id ${id}`)
    this.name = 'RecordNotFoundError'
  }
}

/** The write would break a data rule (bad link, duplicate score, ...). Nothing was written. */
export class DataIntegrityError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DataIntegrityError'
  }
}

/** The new session limit would close the running session at once. The message is for the screen. */
export class SessionLimitError extends DataIntegrityError {
  constructor(message: string) {
    super(message)
    this.name = 'SessionLimitError'
  }
}

/** The length looks wrong (lengthRule.ts), and wasn't confirmed. Nothing was written. */
export class LengthDoubtError extends DataIntegrityError {
  constructor(message: string) {
    super(message)
    this.name = 'LengthDoubtError'
  }
}

/** The clock time looks wrong next to the last one, and wasn't confirmed. Nothing was written. */
export class ClockDoubtError extends DataIntegrityError {
  constructor(message: string) {
    super(message)
    this.name = 'ClockDoubtError'
  }
}

/** A game with this title exists (addGame.ts), and adding another wasn't confirmed. Nothing was written. The message is for the screen. */
export class SameTitleError extends DataIntegrityError {
  constructor(message: string) {
    super(message)
    this.name = 'SameTitleError'
  }
}
