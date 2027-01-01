import { describe, expect, it } from 'vitest'
import { buildExport, EXPORT_FORMAT, EXPORT_SCHEMA_VERSION, exportToJson, type ExportTables } from './exportImport'
import { IMPORT_MIGRATIONS, ImportError, MAX_REPORTED_PROBLEMS, parseImport } from './importFile'
import {
  SETTINGS_ID,
  type ClockReading,
  type Game,
  type LogEntry,
  type Playthrough,
  type RubricScore,
  type Session,
} from './types'

const T = '2026-12-16T15:00:00.000Z'
const T2 = '2026-12-16T16:00:00.000Z'
const base = (id: string) => ({ id, createdAt: T, updatedAt: T, deletedAt: null })

const game = (id: string, extra: Partial<Game> = {}): Game => ({
  ...base(id),
  title: `Game ${id}`,
  coverArtUrl: null,
  stage: 'playing',
  upNextPosition: null,
  releaseDate: '2027-09',
  dayOne: false,
  completionGoal: 'none',
  trophyProgressPercent: null,
  missableNotes: '',
  reviewText: '',
  tier: null,
  loggingStyle: null,
  endless: false,
  platform: null,
  ...extra,
})
const playthrough = (id: string, gameId: string): Playthrough => ({
  ...base(id),
  gameId,
  platform: 'PS5',
  label: '',
  startedAt: T,
  endedAt: null,
  endedOn: null, outcome: null,
})
const session = (id: string, playthroughId: string, extra: Partial<Session> = {}): Session => ({
  ...base(id),
  playthroughId,
  startedAt: T,
  endedAt: T2,
  endState: 'known',
  stillPlayingAt: null,
  ...extra,
})
const reading = (id: string, playthroughId: string, sessionId: string | null): ClockReading => ({
  ...base(id),
  playthroughId,
  sessionId,
  inGameMinutes: 1930,
  takenAt: T,
  source: 'manual',
})
const entry = (id: string, extra: Partial<LogEntry> = {}): LogEntry => ({
  ...base(id),
  gameId: 'g1',
  playthroughId: 'p1',
  sessionId: 's1',
  loggedAt: T,
  text: 'Aerith!',
  type: 'thought',
  doneAt: null,
  ...extra,
})
const score = (id: string, extra: Partial<RubricScore> = {}): RubricScore => ({
  ...base(id),
  gameId: 'g1',
  subcategoryId: 'sub1',
  points: 8,
  maxPointsAtScoring: 10,
  ...extra,
})

/** A small valid data set with a record in every table. */
function goodTables(): ExportTables {
  return {
    games: [game('g1'), game('g2', { deletedAt: T2 })],
    playthroughs: [playthrough('p1', 'g1'), playthrough('p2', 'g2')],
    sessions: [session('s1', 'p1')],
    clockReadings: [reading('c1', 'p1', 's1'), reading('c2', 'p1', null)],
    logEntries: [entry('e1'), entry('e2', { playthroughId: null, sessionId: null })],
    rubricCategories: [{ ...base('cat1'), name: 'Story', displayOrder: 1 }],
    rubricSubcategories: [{ ...base('sub1'), categoryId: 'cat1', name: 'Writing', maxPoints: 10, displayOrder: 1 }],
    rubricScores: [score('r1')],
    settings: [{ ...base(SETTINGS_ID), sessionMaxMinutes: 180, pinnedGameId: 'g2', loggingStyle: 'startEnd', weeklyDay: 0, weeklyCheckedAt: null }],
  }
}

const fileText = (tables: ExportTables) => exportToJson(buildExport({ tables, exportedAt: T, appVersion: '0.1.0' }))

/** Export text edited as a plain object, to make files the app itself would never write. */
function editedText(edit: (file: Record<string, any>) => void, tables = goodTables()): string {
  const file = JSON.parse(fileText(tables))
  edit(file)
  return JSON.stringify(file)
}

/** The problems parseImport reports, or [] if it accepts the text. */
function problemsOf(text: string): string[] {
  try {
    parseImport(text)
    return []
  } catch (error) {
    if (error instanceof ImportError) return error.problems
    throw error
  }
}

describe('parseImport: accepts', () => {
  it('a valid file, unchanged (incl. deleted records and a pin to a deleted game)', () => {
    const tables = goodTables()
    expect(parseImport(fileText(tables))).toEqual(buildExport({ tables, exportedAt: T, appVersion: '0.1.0' }))
  })

  it('an empty export (fresh install, settings never saved)', () => {
    const tables = goodTables()
    for (const name of Object.keys(tables) as (keyof ExportTables)[]) tables[name] = []
    expect(parseImport(fileText(tables)).tables).toEqual(tables)
  })

  it('a live note naming a deleted session (the data layer allows it)', () => {
    const tables = goodTables()
    tables.sessions = [session('s1', 'p1', { deletedAt: T2 })]
    expect(problemsOf(fileText(tables))).toEqual([])
  })

  it('one open session, and a deleted open one next to it', () => {
    const tables = goodTables()
    tables.sessions = [session('s1', 'p1', { endedAt: null }), session('s2', 'p1', { endedAt: null, deletedAt: T2 })]
    expect(problemsOf(fileText(tables))).toEqual([])
  })
})

describe('parseImport: refuses the file as a whole', () => {
  it('text that is not JSON', () => {
    expect(problemsOf('not json {')).toEqual([expect.stringContaining("isn't valid JSON")])
  })

  it('JSON that is not a Checkpoint export', () => {
    expect(problemsOf('{"hello": 1}')).toEqual([expect.stringContaining("isn't a Checkpoint export")])
    expect(problemsOf('[1, 2]')).toEqual([expect.stringContaining("isn't a Checkpoint export")])
  })

  it('a file from a newer version of the app, with a clear message', () => {
    const text = editedText((f) => (f.schemaVersion = EXPORT_SCHEMA_VERSION + 1))
    expect(() => parseImport(text)).toThrow(ImportError)
    expect(problemsOf(text)).toEqual([
      `the file was made by a newer version of Checkpoint (file schema ${EXPORT_SCHEMA_VERSION + 1}, this app reads up to ${EXPORT_SCHEMA_VERSION}). Update the app, then import again`,
    ])
  })

  it('a schemaVersion that is not a whole number of at least 1', () => {
    for (const bad of [0, 1.5, '2', null]) {
      expect(problemsOf(editedText((f) => (f.schemaVersion = bad)))).toEqual([expect.stringContaining('schemaVersion')])
    }
  })

  it('a bad header, missing tables, unknown tables and non-record items', () => {
    const text = editedText((f) => {
      f.exportedAt = 'yesterday'
      delete f.appVersion
      delete f.tables.sessions
      f.tables.friends = []
      f.tables.games.push('FF7')
    })
    expect(problemsOf(text)).toEqual([
      expect.stringContaining('exportedAt'),
      'appVersion must be text',
      'unknown table "friends" (its data would be lost)',
      'games[2] isn\'t a record',
      'table sessions is missing or not a list',
    ])
  })
})

describe('parseImport: refuses bad records', () => {
  it('a wrong-typed, missing or unknown field', () => {
    const text = editedText((f) => {
      f.tables.games[0].stage = 'beaten'
      f.tables.games[0].dayOne = 'yes'
      delete f.tables.sessions[0].endState
      f.tables.logEntries[0].mood = 'happy'
    })
    expect(problemsOf(text)).toEqual([
      expect.stringMatching(/^games g1: stage must be one of .*playing.* \(got "beaten"\)$/),
      'games g1: dayOne must be true or false (got "yes")',
      'sessions s1: endState is missing',
      'logEntries e1: unknown field "mood"',
    ])
  })

  it('a clock time that is not whole minutes from 0 up', () => {
    const [bad] = problemsOf(editedText((f) => { f.tables.clockReadings[0].inGameMinutes = -5 }))
    expect(bad).toMatch(/inGameMinutes must be whole minutes, 0 or more \(got -5\)/)
    expect(problemsOf(editedText((f) => { f.tables.clockReadings[0].inGameMinutes = 1.5 }))).toHaveLength(1)
  })

  it('timestamps not in the exact toISOString() shape (times are compared as text)', () => {
    for (const bad of ['2026-12-16T15:00:00Z', '2026-12-16T10:00:00.000-05:00', '2026-02-30T00:00:00.000Z', 1765897200000]) {
      const text = editedText((f) => (f.tables.sessions[0].startedAt = bad))
      expect(problemsOf(text)).toEqual([expect.stringContaining('sessions s1: startedAt must be a UTC time')])
    }
  })

  it('release dates that are not YYYY, YYYY-MM or YYYY-MM-DD', () => {
    for (const bad of ['Sept 2027', '2027-13', '2027-9-14']) {
      const text = editedText((f) => (f.tables.games[0].releaseDate = bad))
      expect(problemsOf(text)).toEqual([expect.stringContaining('games g1: releaseDate')])
    }
  })

  it('a duplicate id', () => {
    const tables = goodTables()
    tables.games.push(game('g1'))
    expect(problemsOf(fileText(tables))).toEqual(['games: id g1 appears more than once'])
  })

  it('a link to a record that is not in the file', () => {
    const tables = goodTables()
    tables.clockReadings[1].playthroughId = 'nope'
    tables.settings[0].pinnedGameId = 'gone'
    expect(problemsOf(fileText(tables))).toEqual([
      "clockReadings c2: playthroughId points at playthroughs nope, which isn't in the file",
      "settings 00000000-0000-4000-8000-000000000001: pinnedGameId points at games gone, which isn't in the file",
    ])
  })

  it('linked records that disagree', () => {
    const tables = goodTables()
    tables.logEntries.push(entry('e3', { gameId: 'g2' }))
    tables.clockReadings.push(reading('c3', 'p2', 's1'))
    expect(problemsOf(fileText(tables))).toEqual([
      'logEntries e3: its playthrough belongs to another game',
      'clockReadings c3: its session belongs to another playthrough',
    ])
  })

  it('a session that ends before it starts, and two open sessions', () => {
    const tables = goodTables()
    tables.sessions = [
      session('s1', 'p1', { startedAt: T2, endedAt: T }),
      session('s2', 'p1', { endedAt: null }),
      session('s3', 'p1', { endedAt: null }),
    ]
    expect(problemsOf(fileText(tables))).toEqual([
      'sessions s1: endedAt is before startedAt',
      '2 sessions are open at once (s2, s3); at most 1 is allowed',
    ])
  })

  it('two live scores for one game + subcategory (a deleted one is fine)', () => {
    const tables = goodTables()
    tables.rubricScores.push(score('r2', { deletedAt: T2 }))
    expect(problemsOf(fileText(tables))).toEqual([])
    tables.rubricScores.push(score('r3'))
    expect(problemsOf(fileText(tables))).toEqual([
      'rubricScores: game g1 has more than one score for subcategory sub1',
    ])
  })

  it('bad settings: wrong id, a second record, an invalid session max', () => {
    const tables = goodTables()
    tables.settings[0].sessionMaxMinutes = 0
    tables.settings.push({ ...tables.settings[0], id: 'other', sessionMaxMinutes: 60 })
    expect(problemsOf(fileText(tables))).toEqual([
      'settings: more than one settings record',
      expect.stringContaining('settings: sessionMaxMinutes must be a whole number'),
      `settings: id must be ${SETTINGS_ID} (got other)`,
    ])
  })

  it(`lists at most ${MAX_REPORTED_PROBLEMS} problems, then counts the rest`, () => {
    const text = editedText((f) => {
      for (let i = 0; i < 15; i++) f.tables.rubricCategories.push({ ...base(`x${i}`), displayOrder: 1 })
    })
    const problems = problemsOf(text)
    expect(problems).toHaveLength(MAX_REPORTED_PROBLEMS + 1)
    expect(problems.at(-1)).toBe('…and 5 more')
  })
})

describe('migrations', () => {
  it('has a step from every older schema version to the current one', () => {
    for (let v = 1; v < EXPORT_SCHEMA_VERSION; v++) expect(IMPORT_MIGRATIONS[v], `migration from v${v}`).toBeTypeOf('function')
  })

  it('v1 → v2: sessions gain stillPlayingAt = null, other fields untouched', () => {
    const text = editedText((f) => {
      f.schemaVersion = 1
      for (const s of f.tables.sessions) {
        delete s.stillPlayingAt
        delete s.endState
        s.autoClosed = false
      }
      for (const e of f.tables.logEntries) delete e.doneAt
    })
    const file = parseImport(text)
    expect(file.schemaVersion).toBe(EXPORT_SCHEMA_VERSION)
    expect(file.tables).toEqual(goodTables())
  })

  it('v2 → v3: autoClosed becomes endState; a session waiting to be checked still waits', () => {
    for (const [autoClosed, endState] of [[true, 'unchecked'], [false, 'known']] as const) {
      const text = editedText((f) => {
        f.schemaVersion = 2
        for (const s of f.tables.sessions) {
          delete s.endState
          s.autoClosed = autoClosed
        }
        for (const e of f.tables.logEntries) delete e.doneAt
      })
      const { sessions } = parseImport(text).tables
      expect(sessions.map((s) => s.endState)).toEqual(sessions.map(() => endState))
      expect(sessions.some((s) => 'autoClosed' in s)).toBe(false)
    }
  })

  it('v3 → v4: notes gain doneAt = null (not done), other fields untouched', () => {
    const text = editedText((f) => {
      f.schemaVersion = 3
      for (const e of f.tables.logEntries) delete e.doneAt
    })
    expect(parseImport(text).tables).toEqual(goodTables())
  })

  it('keeps when a note was done, and refuses a doneAt that is not a time', () => {
    const done = (value: unknown) => editedText((f) => void (f.tables.logEntries[0].doneAt = value))
    expect(parseImport(done(T)).tables.logEntries[0].doneAt).toBe(T)
    expect(problemsOf(done('yes'))).toEqual([expect.stringMatching(/doneAt must be a UTC time/)])
  })

  it('v4 → v5: games follow the setting, which stays Start and End; other fields untouched', () => {
    const text = editedText((f) => {
      f.schemaVersion = 4
      for (const r of [...f.tables.games, ...f.tables.settings]) delete r.loggingStyle
    })
    expect(parseImport(text).tables).toEqual(goodTables())
  })

  it('keeps a logging style, and refuses an unknown one', () => {
    const styled = (game: unknown, setting: unknown) =>
      editedText((f) => {
        f.tables.games[0].loggingStyle = game
        f.tables.settings[0].loggingStyle = setting
      })
    const { games, settings } = parseImport(styled('onStop', 'onStop')).tables
    expect([games[0].loggingStyle, games[1].loggingStyle, settings[0].loggingStyle]).toEqual(['onStop', null, 'onStop'])
    expect(problemsOf(styled('never', null))).toEqual([
      expect.stringMatching(/^games g1: loggingStyle must be one of startEnd, onStop, weekly, or null/),
      expect.stringMatching(/^settings .*: loggingStyle must be one of startEnd, onStop, weekly \(got null\)/),
    ])
  })

  it('v5 → v6: no game was marked endless before; other fields untouched', () => {
    const text = editedText((f) => {
      f.schemaVersion = 5
      for (const g of f.tables.games) delete g.endless
    })
    expect(parseImport(text).tables).toEqual(goodTables())
  })

  it('keeps an endless game on break, and refuses an endless that is not true or false', () => {
    const edited = (endless: unknown) =>
      editedText((f) => Object.assign(f.tables.games[0], { endless, stage: 'onBreak' }))
    expect(parseImport(edited(true)).tables.games[0]).toMatchObject({ endless: true, stage: 'onBreak' })
    expect(problemsOf(edited('yes'))).toEqual([expect.stringMatching(/endless must be true or false/)])
  })

  it('v6 → v7: no platform was known for a game; other fields untouched', () => {
    const text = editedText((f) => {
      f.schemaVersion = 6
      for (const g of f.tables.games) delete g.platform
    })
    expect(parseImport(text).tables).toEqual(goodTables())
  })

  it('keeps the platform of a game, and refuses one that is not text', () => {
    const edited = (platform: unknown) => editedText((f) => Object.assign(f.tables.games[0], { platform }))
    expect(parseImport(edited('PS5')).tables.games[0].platform).toBe('PS5')
    expect(problemsOf(edited(5))).toEqual([expect.stringMatching(/platform must be text, or null/)])
  })

  it('v7 → v8: settings gain the weekly check-in, on Sunday and not done yet; other fields untouched', () => {
    const text = editedText((f) => {
      f.schemaVersion = 7
      for (const s of f.tables.settings) {
        delete s.weeklyDay
        delete s.weeklyCheckedAt
      }
    })
    expect(parseImport(text).tables).toEqual(goodTables())
  })

  it('keeps a weekly check-in, and refuses a day that is none', () => {
    const edited = (weeklyDay: unknown) =>
      editedText((f) => {
        Object.assign(f.tables.settings[0], { loggingStyle: 'weekly', weeklyDay, weeklyCheckedAt: T })
        f.tables.clockReadings[0].source = 'weekly'
      })
    const { settings, clockReadings } = parseImport(edited(6)).tables
    expect(settings[0]).toMatchObject({ loggingStyle: 'weekly', weeklyDay: 6, weeklyCheckedAt: T })
    expect(clockReadings[0].source).toBe('weekly')
    expect(problemsOf(edited(7))).toEqual([expect.stringMatching(/weeklyDay must be/)])
  })

  it('v8 → v9: no playthrough had a rough end date; other fields untouched', () => {
    const text = editedText((f) => {
      f.schemaVersion = 8
      for (const p of f.tables.playthroughs) delete p.endedOn
    })
    expect(parseImport(text).tables).toEqual(goodTables())
  })

  it('keeps a past run with a rough end and no start, and refuses an end without an outcome', () => {
    const edited = (run: object) => editedText((f) => Object.assign(f.tables.playthroughs[0], run))
    const past = { startedAt: null, endedAt: null, endedOn: '2019', outcome: 'finished' }
    expect(parseImport(edited(past)).tables.playthroughs[0]).toMatchObject(past)
    expect(problemsOf(edited({ ...past, outcome: null }))).toEqual([expect.stringMatching(/^playthroughs .*outcome/)])
    expect(problemsOf(edited({ ...past, endedOn: '2019-13' }))).toEqual([expect.stringMatching(/endedOn must be a date like/)])
  })

  it('refuses a release date that is not on the calendar', () => {
    const edited = (releaseDate: string) => editedText((f) => Object.assign(f.tables.games[0], { releaseDate }))
    expect(parseImport(edited('2028-02-29')).tables.games[0].releaseDate).toBe('2028-02-29')
    expect(problemsOf(edited('2027-02-30'))).toEqual([expect.stringMatching(/releaseDate must be a date like/)])
  })

  it('a v2 file with a damaged autoClosed is refused, not guessed at', () => {
    const text = editedText((f) => {
      f.schemaVersion = 2
      delete f.tables.sessions[0].endState
      f.tables.sessions[0].autoClosed = 'no'
    })
    expect(problemsOf(text)).toEqual([expect.stringMatching(/^sessions s1: endState must be one of .*untimed.* \(got "no"\)$/)])
  })

  it('a v1 file still gets every check after migrating', () => {
    const text = editedText((f) => {
      f.schemaVersion = 1
      delete f.tables.sessions[0].stillPlayingAt
      f.tables.sessions[0].startedAt = 'last night'
      f.tables.sessions[0].autoClosed = false
      delete f.tables.sessions[0].endState
    })
    expect(problemsOf(text)).toEqual([expect.stringMatching(/^sessions s1: startedAt must be /)])
  })

  it('the format marker is the one export writes', () => {
    expect(JSON.parse(fileText(goodTables())).format).toBe(EXPORT_FORMAT)
  })
})
