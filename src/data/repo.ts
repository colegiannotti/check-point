// The data-access layer: the only way the rest of the app reads or writes records.
//
// Every table gets the same calls: create, get, list, listBy, update,
// softDelete, restore. On top of plain storage, this layer keeps the stored
// data consistent, the way a PLC interlock refuses an unsafe output:
// - It owns the bookkeeping fields (id, createdAt, updatedAt, deletedAt);
//   callers can't set them.
// - It refuses writes that would leave a broken link (see LINKS and checkRules).
// - Deleting a parent soft-deletes what belongs to it, and restore undoes
//   exactly that batch (see CASCADES).
// Each check runs in the same transaction as its write, so nothing can change
// between the check and the write.
//
// The clock and ID generator are passed in (RepoOptions), so tests can use a
// fake clock and get the same timestamps on every run.

import type { BaseRecord, Id, Timestamp } from '../logic'
import type { CheckpointDB, TableName, TableRecords } from './db'

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Tables with the standard create/update/delete calls. Settings is a single record with its own calls (P1.3). */
export type RecordTable = Exclude<TableName, 'settings'>

type BaseField = keyof BaseRecord

/**
 * Parent links that can't change after create. Moving a playthrough to another
 * game would silently break its log entries' gameId agreement, so it's refused;
 * delete and re-create instead. Links not listed here can be edited and are
 * re-checked on every edit.
 */
interface ImmutableFields {
  games: never
  playthroughs: 'gameId'
  sessions: 'playthroughId'
  clockReadings: 'playthroughId'
  logEntries: never
  rubricCategories: never
  rubricSubcategories: never
  rubricScores: 'gameId' | 'subcategoryId'
}

/** What a caller passes to create: every field except the bookkeeping ones. */
export type NewRecord<T extends RecordTable> = Omit<TableRecords[T], BaseField>

/** What a caller passes to update: any editable fields. */
export type RecordChanges<T extends RecordTable> = Partial<
  Omit<TableRecords[T], BaseField | ImmutableFields[T]>
>

/** Fields that link to another record (gameId, sessionId, ...), which listBy can look up by. */
export type LinkField<T extends RecordTable> = Extract<keyof TableRecords[T], `${string}Id`>

export interface ReadOptions {
  /** Include soft-deleted records. Default false. */
  includeDeleted?: boolean
}

export interface RepoOptions {
  /** Current time as an ISO UTC string. Default: the real clock. */
  now?: () => Timestamp
  /** New record id. Default: crypto.randomUUID(). */
  newId?: () => Id
}

export interface Repo<T extends RecordTable> {
  create(input: NewRecord<T>): Promise<TableRecords[T]>
  get(id: Id, options?: ReadOptions): Promise<TableRecords[T] | undefined>
  list(options?: ReadOptions): Promise<TableRecords[T][]>
  listBy(field: LinkField<T>, value: Id, options?: ReadOptions): Promise<TableRecords[T][]>
  update(id: Id, changes: RecordChanges<T>): Promise<TableRecords[T]>
  softDelete(id: Id): Promise<void>
  restore(id: Id): Promise<void>
}

export type Repos = { [T in RecordTable]: Repo<T> }

// ---------------------------------------------------------------------------
// Data rules
// ---------------------------------------------------------------------------

interface Link {
  field: string
  /** The table the link points into. */
  target: RecordTable
  /**
   * True when deleting the parent also deletes this record (see CASCADES).
   * False for the links that may be left pointing at a deleted parent: an
   * entry or reading whose session was deleted (readers treat it as "no
   * session"), and a score whose subcategory was deleted (P4b.1's rule).
   */
  cascades: boolean
}

/**
 * Every link from a record to its parent. A non-null link must point at a
 * record that exists and isn't soft-deleted, on create, update and restore.
 * One exception: a non-cascading link that was left pointing at a deleted
 * parent may stay as it is, so the record can still be edited or restored.
 * Setting or changing a link to point at a deleted parent is always refused.
 */
const LINKS: Record<RecordTable, Link[]> = {
  games: [],
  playthroughs: [{ field: 'gameId', target: 'games', cascades: true }],
  sessions: [{ field: 'playthroughId', target: 'playthroughs', cascades: true }],
  clockReadings: [
    { field: 'playthroughId', target: 'playthroughs', cascades: true },
    { field: 'sessionId', target: 'sessions', cascades: false },
  ],
  logEntries: [
    { field: 'gameId', target: 'games', cascades: true },
    { field: 'playthroughId', target: 'playthroughs', cascades: true },
    { field: 'sessionId', target: 'sessions', cascades: false },
  ],
  rubricCategories: [],
  rubricSubcategories: [{ field: 'categoryId', target: 'rubricCategories', cascades: true }],
  rubricScores: [
    { field: 'gameId', target: 'games', cascades: true },
    { field: 'subcategoryId', target: 'rubricSubcategories', cascades: false },
  ],
}

const IMMUTABLE: Record<RecordTable, string[]> = {
  games: [],
  playthroughs: ['gameId'],
  sessions: ['playthroughId'],
  clockReadings: ['playthroughId'],
  logEntries: [],
  rubricCategories: [],
  rubricSubcategories: [],
  rubricScores: ['gameId', 'subcategoryId'],
}

/**
 * What soft-deleting a record also soft-deletes: the child records whose
 * `field` points at it. Applied recursively (game → playthroughs → sessions).
 *
 * Not cascaded on purpose:
 * - Session: its log entries and clock readings survive and read as "no
 *   session" (deleting a mistaken session shouldn't throw away notes).
 * - Rubric subcategory: what happens to its scores is P4b.1's rule.
 */
const CASCADES: Record<RecordTable, { table: RecordTable; field: string }[]> = {
  games: [
    { table: 'playthroughs', field: 'gameId' },
    { table: 'logEntries', field: 'gameId' },
    { table: 'rubricScores', field: 'gameId' },
  ],
  playthroughs: [
    { table: 'sessions', field: 'playthroughId' },
    { table: 'clockReadings', field: 'playthroughId' },
    { table: 'logEntries', field: 'playthroughId' },
  ],
  sessions: [],
  clockReadings: [],
  logEntries: [],
  rubricCategories: [{ table: 'rubricSubcategories', field: 'categoryId' }],
  rubricSubcategories: [],
  rubricScores: [],
}

const BASE_FIELDS: readonly string[] = ['id', 'createdAt', 'updatedAt', 'deletedAt']

// Records are handled as loose objects inside this file; the public Repo<T>
// interface above is what gives callers exact types.
type AnyRecord = BaseRecord & Record<string, unknown>

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

export function createRepos(db: CheckpointDB, options: RepoOptions = {}): Repos {
  const now = options.now ?? (() => new Date().toISOString())
  const newId = options.newId ?? (() => crypto.randomUUID())

  const table = (name: RecordTable) => db.table<AnyRecord, Id>(name)

  /** Run fn in one read-write transaction over every table, so checks and writes are atomic. */
  const inTransaction = <R>(fn: () => Promise<R>): Promise<R> =>
    db.transaction('rw', db.tables, fn)

  async function getLive(name: RecordTable, id: Id): Promise<AnyRecord | undefined> {
    const record = await table(name).get(id)
    return record && record.deletedAt === null ? record : undefined
  }

  /**
   * Throws DataIntegrityError if `record` (about to be stored in `name`) breaks
   * a rule. `previous` is the stored version on update/restore, undefined on create.
   */
  async function checkRules(name: RecordTable, record: AnyRecord, previous?: AnyRecord): Promise<void> {
    // 1. Every set link points at a live record (or, for a non-cascading link
    //    left unchanged, at a record that still exists but was deleted).
    const parents: Record<string, AnyRecord> = {}
    for (const link of LINKS[name]) {
      const parentId = record[link.field] as Id | null
      if (parentId === null) continue
      const parent = await table(link.target).get(parentId)
      const unchanged = previous !== undefined && previous[link.field] === parentId
      const allowed = parent && (parent.deletedAt === null || (!link.cascades && unchanged))
      if (!allowed) {
        throw new DataIntegrityError(
          `${name}.${link.field}: ${link.target} ${parentId} doesn't exist or is deleted`,
        )
      }
      parents[link.field] = parent
    }

    // 2. Links that must agree with each other.
    if (name === 'logEntries') {
      const playthrough = parents.playthroughId
      if (playthrough && playthrough.gameId !== record.gameId) {
        throw new DataIntegrityError(
          `logEntries: playthrough ${playthrough.id} belongs to game ${String(playthrough.gameId)}, not ${String(record.gameId)}`,
        )
      }
      const session = parents.sessionId
      if (session && session.playthroughId !== record.playthroughId) {
        throw new DataIntegrityError(
          `logEntries: session ${session.id} belongs to playthrough ${String(session.playthroughId)}, not ${String(record.playthroughId)}`,
        )
      }
    }
    if (name === 'clockReadings') {
      const session = parents.sessionId
      if (session && session.playthroughId !== record.playthroughId) {
        throw new DataIntegrityError(
          `clockReadings: session ${session.id} belongs to playthrough ${String(session.playthroughId)}, not ${String(record.playthroughId)}`,
        )
      }
    }

    // 3. At most one live score per game + subcategory.
    if (name === 'rubricScores') {
      const sameGame = await table('rubricScores').where('gameId').equals(record.gameId as Id).toArray()
      const duplicate = sameGame.find(
        (s) => s.id !== record.id && s.deletedAt === null && s.subcategoryId === record.subcategoryId,
      )
      if (duplicate) {
        throw new DataIntegrityError(
          `rubricScores: game ${String(record.gameId)} already has score ${duplicate.id} for subcategory ${String(record.subcategoryId)}`,
        )
      }
    }
  }

  /** Soft-delete `record` and, recursively, its live children, all with the same stamp. */
  async function cascadeDelete(name: RecordTable, record: AnyRecord, stamp: Timestamp) {
    if (record.deletedAt === null) {
      await table(name).put({ ...record, deletedAt: stamp, updatedAt: stamp })
    }
    for (const child of CASCADES[name]) {
      const children = await table(child.table).where(child.field).equals(record.id).toArray()
      for (const c of children) {
        if (c.deletedAt === null) await cascadeDelete(child.table, c, stamp)
      }
    }
  }

  /**
   * Restore `record` and, recursively, the children deleted in the same batch
   * (same deletedAt stamp). Children deleted on their own earlier have a
   * different stamp and stay deleted.
   */
  async function cascadeRestore(name: RecordTable, record: AnyRecord, stamp: Timestamp, at: Timestamp) {
    await table(name).put({ ...record, deletedAt: null, updatedAt: at })
    for (const child of CASCADES[name]) {
      const children = await table(child.table).where(child.field).equals(record.id).toArray()
      for (const c of children) {
        // A child can be reached twice (an entry via its game and its playthrough);
        // re-read so the second visit sees the first one's change.
        const current = await table(child.table).get(c.id)
        if (current && current.deletedAt === stamp) {
          await cascadeRestore(child.table, current, stamp, at)
        }
      }
    }
  }

  function makeRepo<T extends RecordTable>(name: T): Repo<T> {
    type R = TableRecords[T]

    const visible = (records: AnyRecord[], opts?: ReadOptions) =>
      (opts?.includeDeleted ? records : records.filter((r) => r.deletedAt === null)) as unknown as R[]

    return {
      create(input) {
        return inTransaction(async () => {
          const stamp = now()
          for (const key of Object.keys(input)) {
            if (BASE_FIELDS.includes(key)) {
              throw new DataIntegrityError(`${name}: ${key} is set by the data layer, not the caller`)
            }
          }
          const record = {
            ...(input as object),
            id: newId(),
            createdAt: stamp,
            updatedAt: stamp,
            deletedAt: null,
          } as AnyRecord
          await checkRules(name, record)
          await table(name).add(record)
          return record as unknown as R
        })
      },

      async get(id, opts) {
        const record = await table(name).get(id)
        if (!record) return undefined
        return visible([record], opts)[0]
      },

      async list(opts) {
        return visible(await table(name).toArray(), opts)
      },

      async listBy(field, value, opts) {
        return visible(await table(name).where(field).equals(value).toArray(), opts)
      },

      update(id, changes) {
        return inTransaction(async () => {
          for (const key of Object.keys(changes)) {
            if (BASE_FIELDS.includes(key)) {
              throw new DataIntegrityError(`${name}: ${key} is set by the data layer, not the caller`)
            }
            if (IMMUTABLE[name].includes(key)) {
              throw new DataIntegrityError(`${name}: ${key} can't change after create`)
            }
          }
          const existing = await getLive(name, id)
          if (!existing) throw new RecordNotFoundError(name, id)
          const record = { ...existing, ...(changes as object), updatedAt: now() } as AnyRecord
          await checkRules(name, record, existing)
          await table(name).put(record)
          return record as unknown as R
        })
      },

      softDelete(id) {
        return inTransaction(async () => {
          const existing = await getLive(name, id)
          if (!existing) throw new RecordNotFoundError(name, id)
          await cascadeDelete(name, existing, now())
        })
      },

      restore(id) {
        return inTransaction(async () => {
          const existing = await table(name).get(id)
          if (!existing) throw new RecordNotFoundError(name, id)
          if (existing.deletedAt === null) return
          // Its parents must be live again first (restore the game before its playthrough).
          await checkRules(name, { ...existing, deletedAt: null }, existing)
          await cascadeRestore(name, existing, existing.deletedAt, now())
        })
      },
    }
  }

  return {
    games: makeRepo('games'),
    playthroughs: makeRepo('playthroughs'),
    sessions: makeRepo('sessions'),
    clockReadings: makeRepo('clockReadings'),
    logEntries: makeRepo('logEntries'),
    rubricCategories: makeRepo('rubricCategories'),
    rubricSubcategories: makeRepo('rubricSubcategories'),
    rubricScores: makeRepo('rubricScores'),
  }
}
