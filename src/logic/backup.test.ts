import { describe, expect, it } from 'vitest'
import { backupCounts, formatCounts, hasNoRecords } from './backup'
import { EXPORT_TABLE_NAMES, type ExportTables } from './exportImport'

const empty = () => Object.fromEntries(EXPORT_TABLE_NAMES.map((name) => [name, []])) as unknown as ExportTables
const live = { deletedAt: null }
const deleted = { deletedAt: '2026-12-29T15:00:00.000Z' }
const tables = (parts: object) => ({ ...empty(), ...parts }) as ExportTables

describe('backupCounts', () => {
  it('counts games, sessions and notes, leaving out deleted ones', () => {
    const counts = backupCounts(tables({ games: [live, live, deleted], sessions: [live], logEntries: [deleted] }))
    expect(counts).toEqual({ games: 2, sessions: 1, notes: 0 })
  })
})

describe('formatCounts', () => {
  it('reads as a line, with singulars', () => {
    expect(formatCounts({ games: 5, sessions: 12, notes: 30 })).toBe('5 games, 12 sessions, 30 notes')
    expect(formatCounts({ games: 1, sessions: 1, notes: 1 })).toBe('1 game, 1 session, 1 note')
    expect(formatCounts({ games: 0, sessions: 0, notes: 0 })).toBe('0 games, 0 sessions, 0 notes')
  })
})

describe('hasNoRecords', () => {
  it('is true only when every table is empty', () => {
    expect(hasNoRecords(empty())).toBe(true)
  })

  it('is false when only a deleted record or a setting is there: it is still worth a backup', () => {
    expect(hasNoRecords(tables({ games: [deleted] }))).toBe(false)
    expect(hasNoRecords(tables({ settings: [live] }))).toBe(false)
  })
})
