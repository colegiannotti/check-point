import { describe, expect, it } from 'vitest'
import {
  buildExport,
  EXPORT_FORMAT,
  EXPORT_SCHEMA_VERSION,
  EXPORT_TABLE_NAMES,
  exportFileName,
  exportToJson,
  type ExportTables,
} from './exportImport'
import type { Game, Settings } from './types'

const T = '2026-12-16T15:00:00.000Z'

function game(id: string, extra: Partial<Game> = {}): Game {
  return {
    id,
    createdAt: T,
    updatedAt: T,
    deletedAt: null,
    title: `Game ${id}`,
    coverArtUrl: null,
    stage: 'backlog',
    upNextPosition: null,
    releaseDate: null,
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
  }
}

function emptyTables(): ExportTables {
  return {
    games: [],
    playthroughs: [],
    sessions: [],
    clockReadings: [],
    logEntries: [],
    rubricCategories: [],
    rubricSubcategories: [],
    rubricScores: [],
    settings: [],
  }
}

describe('buildExport', () => {
  it('writes the header and every table', () => {
    const file = buildExport({ tables: emptyTables(), exportedAt: T, appVersion: '1.2.3' })
    expect(file).toEqual({
      format: EXPORT_FORMAT,
      schemaVersion: EXPORT_SCHEMA_VERSION,
      exportedAt: T,
      appVersion: '1.2.3',
      tables: emptyTables(),
    })
    expect(Object.keys(file.tables)).toEqual([...EXPORT_TABLE_NAMES])
  })

  it('keeps soft-deleted records', () => {
    const tables = { ...emptyTables(), games: [game('a', { deletedAt: T })] }
    const file = buildExport({ tables, exportedAt: T, appVersion: '0.0.0' })
    expect(file.tables.games).toEqual([game('a', { deletedAt: T })])
  })

  it('sorts each table by id, so input order does not change the file', () => {
    const a = buildExport({
      tables: { ...emptyTables(), games: [game('c'), game('a'), game('B'), game('b')] },
      exportedAt: T,
      appVersion: '0.0.0',
    })
    const b = buildExport({
      tables: { ...emptyTables(), games: [game('b'), game('B'), game('c'), game('a')] },
      exportedAt: T,
      appVersion: '0.0.0',
    })
    // Code-unit order: uppercase sorts before lowercase, on every device.
    expect(a.tables.games.map((g) => g.id)).toEqual(['B', 'a', 'b', 'c'])
    expect(exportToJson(a)).toBe(exportToJson(b))
  })

  it('copies records, so changing the input afterwards does not change the export', () => {
    const settings: Settings = {
      id: 's',
      createdAt: T,
      updatedAt: T,
      deletedAt: null,
      sessionMaxMinutes: 240,
      pinnedGameId: null,
      loggingStyle: 'startEnd',
      weeklyDay: 0,
      weeklyCheckedAt: null,
    }
    const tables = { ...emptyTables(), settings: [settings] }
    const file = buildExport({ tables, exportedAt: T, appVersion: '0.0.0' })
    settings.sessionMaxMinutes = 60
    tables.settings.push({ ...settings, id: 't' })
    expect(file.tables.settings).toEqual([{ ...settings, sessionMaxMinutes: 240 }])
  })
})

describe('exportToJson', () => {
  it('round-trips through JSON.parse unchanged', () => {
    const file = buildExport({
      tables: { ...emptyTables(), games: [game('a', { releaseDate: '2027-09', deletedAt: T })] },
      exportedAt: T,
      appVersion: '0.0.0',
    })
    const text = exportToJson(file)
    expect(JSON.parse(text)).toEqual(file)
    expect(text.endsWith('}\n')).toBe(true)
  })
})

describe('exportFileName', () => {
  it('uses the export time without colons or milliseconds', () => {
    expect(exportFileName('2026-12-16T14:05:09.123Z')).toBe('checkpoint-2026-12-16T14-05-09Z.json')
  })
})
