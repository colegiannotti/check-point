// Import: read an export file's text and turn it into records the app can store.
//
// Import replaces all data (SPEC: Export and import), so a bad file must be
// caught here, before anything is written. parseImport either returns a fully
// checked ExportFile at the current schema version, or throws an ImportError
// listing what's wrong. Writing the records is src/data's job (importData.ts).
//
// Steps, in order:
// 1. Is it JSON, and a Checkpoint export (the format marker)?
// 2. Schema version: newer than this app = refused (we can't know what its new
//    fields mean); older = run through the migrations below, one version at a time.
// 3. Every record: exactly the fields its type has, each the right kind of value.
// 4. Rules between records that the data layer also enforces: ids unique, links
//    point at a record in the file, linked records agree, one open session,
//    one live score per game + subcategory.
//
// What it deliberately does not check: rules the data layer doesn't enforce
// either (e.g. trophy % between 0 and 100). Anything the app itself can save
// must import again, or a real backup could be refused.

import { isCalendarDate } from './calendarDate'
import { isClockMinutes } from './clockRule'
import {
  EXPORT_FORMAT,
  EXPORT_SCHEMA_VERSION,
  EXPORT_TABLE_NAMES,
  type ExportFile,
  type ExportTables,
} from './exportImport'
import { runProblem } from './runs'
import { settingsProblems } from './settings'
import {
  CLOCK_READING_SOURCES,
  COMPLETION_GOALS,
  LIFECYCLE_STAGES,
  LOG_ENTRY_TYPES,
  LOGGING_STYLES,
  PLAYTHROUGH_OUTCOMES,
  SESSION_END_STATES,
  SETTINGS_ID,
  TIERS,
} from './types'

/** Import was refused. `problems` lists each reason, for showing to the user. */
export class ImportError extends Error {
  readonly problems: string[]

  constructor(problems: string[]) {
    super(`Import refused: ${problems.join('; ')}`)
    this.name = 'ImportError'
    this.problems = problems
  }
}

/** At most this many problems are listed; the rest are counted ("…and 7 more"). */
export const MAX_REPORTED_PROBLEMS = 10

// ---------------------------------------------------------------------------
// Migrations
// ---------------------------------------------------------------------------

/** A file's tables before validation: lists of plain objects whose fields are not yet checked. */
export type RawTables = Record<string, Record<string, unknown>[]>

/**
 * IMPORT_MIGRATIONS[n] turns a version-n file's tables into version n+1.
 * A file at version 1 runs [1], then [2], … up to EXPORT_SCHEMA_VERSION.
 * Each step mirrors the Dexie upgrade for the same version (src/data/db.ts).
 * A test checks there's a step for every version below the current one.
 */
export const IMPORT_MIGRATIONS: Readonly<Record<number, (tables: RawTables) => RawTables>> = {
  // v1 → v2 (P1.6): sessions gain stillPlayingAt; never confirmed = null.
  1: (tables) => ({
    ...tables,
    sessions: (tables.sessions ?? []).map((s) => ({ stillPlayingAt: null, ...s })),
  }),
  // v2 → v3 (P2.17): endState replaces autoClosed. Anything but true or false
  // is passed on as it is, so the field check below refuses it.
  2: (tables) => ({
    ...tables,
    sessions: (tables.sessions ?? []).map(({ autoClosed, ...s }) => ({
      ...s,
      endState: autoClosed === true ? 'unchecked' : autoClosed === false ? 'known' : autoClosed,
    })),
  }),
  // v3 → v4 (P2.18): notes gain doneAt; nothing was marked done before = null.
  3: (tables) => ({
    ...tables,
    logEntries: (tables.logEntries ?? []).map((e) => ({ doneAt: null, ...e })),
  }),
  // v4 → v5 (P2.19): games follow the setting, which stays what the app did before.
  4: (tables) => ({
    ...tables,
    games: (tables.games ?? []).map((g) => ({ loggingStyle: null, ...g })),
    settings: (tables.settings ?? []).map((s) => ({ loggingStyle: 'startEnd', ...s })),
  }),
  // v5 → v6 (P4a.1): no game was marked endless before. The new stage needs no change.
  5: (tables) => ({
    ...tables,
    games: (tables.games ?? []).map((g) => ({ endless: false, ...g })),
  }),
  // v6 → v7 (P4a.4): games gain platform, which only playthroughs had = null.
  6: (tables) => ({
    ...tables,
    games: (tables.games ?? []).map((g) => ({ platform: null, ...g })),
  }),
  // v7 → v8 (P2.22): the weekly check-in, on Sunday and never done. The new
  // logging style and clock reading source need no change to stored records.
  7: (tables) => ({
    ...tables,
    settings: (tables.settings ?? []).map((s) => ({ weeklyDay: 0, weeklyCheckedAt: null, ...s })),
  }),
  // v8 → v9 (P4a.11): playthroughs gain endedOn, a rough end date; none had one.
  8: (tables) => ({
    ...tables,
    playthroughs: (tables.playthroughs ?? []).map((p) => ({ endedOn: null, ...p })),
  }),
}

// ---------------------------------------------------------------------------
// Field rules
// ---------------------------------------------------------------------------

interface FieldRule {
  ok: (value: unknown) => boolean
  /** What the value should be, for the error message. */
  expected: string
}

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** Exactly the shape toISOString() writes, and a real moment (no Feb 30). */
function isTimestamp(value: unknown): boolean {
  if (typeof value !== 'string' || !ISO_UTC.test(value)) return false
  const time = Date.parse(value)
  return !Number.isNaN(time) && new Date(time).toISOString() === value
}

const text: FieldRule = { ok: (v) => typeof v === 'string', expected: 'text' }
const id: FieldRule = { ok: (v) => typeof v === 'string' && v !== '', expected: 'an id' }
const timestamp: FieldRule = {
  ok: isTimestamp,
  expected: 'a UTC time like 2026-12-16T15:00:00.000Z',
}
const number: FieldRule = { ok: (v) => typeof v === 'number' && Number.isFinite(v), expected: 'a number' }
const clockMinutes: FieldRule = {
  ok: (v) => typeof v === 'number' && isClockMinutes(v),
  expected: 'whole minutes, 0 or more',
}
const boolean: FieldRule = { ok: (v) => typeof v === 'boolean', expected: 'true or false' }
const calendarDate: FieldRule = {
  ok: (v) => typeof v === 'string' && isCalendarDate(v),
  expected: 'a date like 2027, 2027-09 or 2027-09-14',
}

function oneOf(values: readonly string[]): FieldRule {
  return { ok: (v) => typeof v === 'string' && values.includes(v), expected: `one of ${values.join(', ')}` }
}

function orNull(rule: FieldRule): FieldRule {
  return { ok: (v) => v === null || rule.ok(v), expected: `${rule.expected}, or null` }
}

const BASE_FIELDS = { id, createdAt: timestamp, updatedAt: timestamp, deletedAt: orNull(timestamp) }

/**
 * Every field of every record type. The `satisfies` line makes the compiler
 * check this list against the types in types.ts: adding a field to a type
 * without adding its rule here is a compile error.
 */
const FIELD_RULES = {
  games: {
    ...BASE_FIELDS,
    title: text,
    coverArtUrl: orNull(text),
    stage: oneOf(LIFECYCLE_STAGES),
    upNextPosition: orNull(number),
    releaseDate: orNull(calendarDate),
    dayOne: boolean,
    completionGoal: oneOf(COMPLETION_GOALS),
    trophyProgressPercent: orNull(number),
    missableNotes: text,
    reviewText: text,
    tier: orNull(oneOf(TIERS)),
    loggingStyle: orNull(oneOf(LOGGING_STYLES)),
    endless: boolean,
    platform: orNull(text),
  },
  playthroughs: {
    ...BASE_FIELDS,
    gameId: id,
    platform: orNull(text),
    label: text,
    startedAt: orNull(timestamp),
    endedAt: orNull(timestamp),
    endedOn: orNull(calendarDate),
    outcome: orNull(oneOf(PLAYTHROUGH_OUTCOMES)),
  },
  sessions: {
    ...BASE_FIELDS,
    playthroughId: id,
    startedAt: timestamp,
    endedAt: orNull(timestamp),
    endState: oneOf(SESSION_END_STATES),
    stillPlayingAt: orNull(timestamp),
  },
  clockReadings: {
    ...BASE_FIELDS,
    playthroughId: id,
    sessionId: orNull(id),
    inGameMinutes: clockMinutes,
    takenAt: timestamp,
    source: oneOf(CLOCK_READING_SOURCES),
  },
  logEntries: {
    ...BASE_FIELDS,
    gameId: id,
    playthroughId: orNull(id),
    sessionId: orNull(id),
    loggedAt: timestamp,
    text,
    type: orNull(oneOf(LOG_ENTRY_TYPES)),
    doneAt: orNull(timestamp),
  },
  rubricCategories: { ...BASE_FIELDS, name: text, displayOrder: number },
  rubricSubcategories: { ...BASE_FIELDS, categoryId: id, name: text, maxPoints: number, displayOrder: number },
  rubricScores: { ...BASE_FIELDS, gameId: id, subcategoryId: id, points: number, maxPointsAtScoring: number },
  settings: {
    ...BASE_FIELDS,
    sessionMaxMinutes: number,
    pinnedGameId: orNull(id),
    loggingStyle: oneOf(LOGGING_STYLES),
    weeklyDay: number,
    weeklyCheckedAt: orNull(timestamp),
  },
} satisfies { [T in keyof ExportTables]: Record<keyof ExportTables[T][number], FieldRule> }

/** Links between tables: field → table it points into. Same links as the data layer's LINKS. */
const LINKS: { [T in keyof ExportTables]?: Partial<Record<keyof ExportTables[T][number], keyof ExportTables>> } = {
  playthroughs: { gameId: 'games' },
  sessions: { playthroughId: 'playthroughs' },
  clockReadings: { playthroughId: 'playthroughs', sessionId: 'sessions' },
  logEntries: { gameId: 'games', playthroughId: 'playthroughs', sessionId: 'sessions' },
  rubricSubcategories: { categoryId: 'rubricCategories' },
  rubricScores: { gameId: 'games', subcategoryId: 'rubricSubcategories' },
  settings: { pinnedGameId: 'games' },
}

// ---------------------------------------------------------------------------
// parseImport
// ---------------------------------------------------------------------------

/**
 * Checks an export file's text and returns its contents at the current schema
 * version. Throws ImportError if anything is wrong; nothing is half-accepted.
 */
export function parseImport(fileText: string): ExportFile {
  let data: unknown
  try {
    data = JSON.parse(fileText)
  } catch {
    throw new ImportError(["the file isn't valid JSON, so it isn't a Checkpoint export"])
  }
  if (!isObject(data) || data.format !== EXPORT_FORMAT) {
    throw new ImportError(["the file isn't a Checkpoint export (no checkpoint-export marker)"])
  }

  const version = data.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new ImportError([`schemaVersion must be a whole number of at least 1 (got ${show(version)})`])
  }
  if (version > EXPORT_SCHEMA_VERSION) {
    throw new ImportError([
      `the file was made by a newer version of Checkpoint (file schema ${version}, this app reads up to ${EXPORT_SCHEMA_VERSION}). Update the app, then import again`,
    ])
  }

  // Header and table shape, before migrating (migrations expect lists of objects).
  const problems: string[] = []
  if (!isTimestamp(data.exportedAt)) problems.push(`exportedAt must be ${timestamp.expected}`)
  if (typeof data.appVersion !== 'string') problems.push('appVersion must be text')
  const rawTables = data.tables
  if (!isObject(rawTables)) throw new ImportError([...problems, 'the file has no tables'])
  for (const name of Object.keys(rawTables)) {
    if (!(EXPORT_TABLE_NAMES as readonly string[]).includes(name)) {
      problems.push(`unknown table "${name}" (its data would be lost)`)
    }
  }
  let tables: RawTables = {}
  for (const name of EXPORT_TABLE_NAMES) {
    const list = rawTables[name]
    if (!Array.isArray(list)) {
      problems.push(`table ${name} is missing or not a list`)
      continue
    }
    list.forEach((record: unknown, i) => {
      if (!isObject(record)) problems.push(`${name}[${i}] isn't a record`)
    })
    tables[name] = list.filter(isObject)
  }
  throwIfAny(problems)

  for (let v = version; v < EXPORT_SCHEMA_VERSION; v++) {
    const migrate = IMPORT_MIGRATIONS[v]
    if (!migrate) throw new Error(`No import migration from schema ${v} to ${v + 1}`)
    tables = migrate(tables)
  }

  problems.push(...fieldProblems(tables))
  // Cross-record rules assume every field is valid, so they run only after that passes.
  throwIfAny(problems)
  const checked = tables as unknown as ExportTables
  throwIfAny(recordRuleProblems(checked))

  return {
    format: EXPORT_FORMAT,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: data.exportedAt as string,
    appVersion: data.appVersion as string,
    tables: checked,
  }
}

/** Step 3: every record has exactly its type's fields, each a valid value. */
function fieldProblems(tables: RawTables): string[] {
  const problems: string[] = []
  for (const name of EXPORT_TABLE_NAMES) {
    const rules: Record<string, FieldRule> = FIELD_RULES[name]
    tables[name].forEach((record, i) => {
      const where = typeof record.id === 'string' ? `${name} ${record.id}` : `${name}[${i}]`
      for (const [field, rule] of Object.entries(rules)) {
        if (!(field in record)) problems.push(`${where}: ${field} is missing`)
        else if (!rule.ok(record[field])) {
          problems.push(`${where}: ${field} must be ${rule.expected} (got ${show(record[field])})`)
        }
      }
      for (const field of Object.keys(record)) {
        if (!(field in rules)) problems.push(`${where}: unknown field "${field}"`)
      }
    })
  }
  return problems
}

/** Step 4: rules between records, matching what the data layer refuses to store. */
function recordRuleProblems(tables: ExportTables): string[] {
  const problems: string[] = []

  // Unique ids per table, and an index of each table by id for the link checks.
  const byId = {} as Record<keyof ExportTables, Map<string, Record<string, unknown>>>
  for (const name of EXPORT_TABLE_NAMES) {
    const map = new Map<string, Record<string, unknown>>()
    for (const record of tables[name]) {
      if (map.has(record.id)) problems.push(`${name}: id ${record.id} appears more than once`)
      map.set(record.id, record as unknown as Record<string, unknown>)
    }
    byId[name] = map
  }

  // Every set link points at a record in the file. Deleted parents are fine:
  // a deleted session can still be named by a live note (the data layer allows it).
  for (const name of EXPORT_TABLE_NAMES) {
    const links: Record<string, keyof ExportTables> = LINKS[name] ?? {}
    for (const record of tables[name] as unknown as Record<string, unknown>[]) {
      for (const [field, target] of Object.entries(links)) {
        const parentId = record[field]
        if (parentId !== null && !byId[target].has(parentId as string)) {
          problems.push(`${name} ${String(record.id)}: ${field} points at ${target} ${String(parentId)}, which isn't in the file`)
        }
      }
    }
  }

  // Linked records must agree (same checks as the data layer's checkRules).
  for (const entry of tables.logEntries) {
    const playthrough = entry.playthroughId === null ? undefined : byId.playthroughs.get(entry.playthroughId)
    if (playthrough && playthrough.gameId !== entry.gameId) {
      problems.push(`logEntries ${entry.id}: its playthrough belongs to another game`)
    }
    const session = entry.sessionId === null ? undefined : byId.sessions.get(entry.sessionId)
    if (session && session.playthroughId !== entry.playthroughId) {
      problems.push(`logEntries ${entry.id}: its session belongs to another playthrough`)
    }
  }
  for (const reading of tables.clockReadings) {
    const session = reading.sessionId === null ? undefined : byId.sessions.get(reading.sessionId)
    if (session && session.playthroughId !== reading.playthroughId) {
      problems.push(`clockReadings ${reading.id}: its session belongs to another playthrough`)
    }
  }

  for (const p of tables.playthroughs) {
    const problem = runProblem(p)
    if (problem !== null) problems.push(`playthroughs ${p.id}: ${problem}`)
  }

  // Sessions: end not before start; at most one live open session.
  for (const s of tables.sessions) {
    if (s.endedAt !== null && s.endedAt < s.startedAt) {
      problems.push(`sessions ${s.id}: endedAt is before startedAt`)
    }
  }
  const open = tables.sessions.filter((s) => s.deletedAt === null && s.endedAt === null)
  if (open.length > 1) problems.push(`${open.length} sessions are open at once (${open.map((s) => s.id).join(', ')}); at most 1 is allowed`)

  // At most one live score per game + subcategory.
  const scored = new Set<string>()
  for (const score of tables.rubricScores) {
    if (score.deletedAt !== null) continue
    const key = `${score.gameId} ${score.subcategoryId}`
    if (scored.has(key)) {
      problems.push(`rubricScores: game ${score.gameId} has more than one score for subcategory ${score.subcategoryId}`)
    }
    scored.add(key)
  }

  // Settings: at most one record, with the fixed id, and valid values.
  if (tables.settings.length > 1) problems.push('settings: more than one settings record')
  for (const s of tables.settings) {
    if (s.id !== SETTINGS_ID) problems.push(`settings: id must be ${SETTINGS_ID} (got ${s.id})`)
    problems.push(...settingsProblems(s).map((p) => `settings: ${p}`))
  }

  return problems
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A value as it appeared in the file, shortened for error messages. */
function show(value: unknown): string {
  const s = value === undefined ? 'nothing' : JSON.stringify(value)
  return s.length > 40 ? `${s.slice(0, 37)}...` : s
}

function throwIfAny(problems: string[]): void {
  if (problems.length === 0) return
  const shown = problems.slice(0, MAX_REPORTED_PROBLEMS)
  const more = problems.length - shown.length
  throw new ImportError(more > 0 ? [...shown, `…and ${more} more`] : shown)
}
