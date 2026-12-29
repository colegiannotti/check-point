import { describe, expect, it } from 'vitest'
import { gameNotes, homeNotes, noteLabel } from './notes'
import type { LogEntry } from './types'

const T0 = '2026-12-01T00:00:00.000Z'
const at = (d: number, h = 0) => new Date(Date.UTC(2026, 11, d, h)).toISOString()

function note(id: string, loggedAt: string, extra: Partial<LogEntry> = {}): LogEntry {
  return {
    id, createdAt: T0, updatedAt: T0, deletedAt: null, gameId: 'g', playthroughId: null, sessionId: null,
    loggedAt, text: `text ${id}`, type: null, doneAt: null, ...extra,
  }
}
const next = (id: string, loggedAt: string, extra: Partial<LogEntry> = {}) =>
  note(id, loggedAt, { type: 'nextSessionNote', ...extra })
const ids = (notes: LogEntry[]) => notes.map((n) => n.id)
const home = (entries: LogEntry[]) => {
  const { leftOff, recent, count } = homeNotes('g', entries)
  return { leftOff: leftOff?.id ?? null, recent: ids(recent), count }
}

describe('gameNotes', () => {
  it("lists this game's notes, newest first, without deleted ones or other games'", () => {
    const entries = [note('a', at(1)), note('b', at(3)), note('c', at(2)), note('x', at(4), { deletedAt: T0 }), note('y', at(5), { gameId: 'h' })]
    expect(ids(gameNotes('g', entries))).toEqual(['b', 'c', 'a'])
  })

  it('breaks a tie by the lower id so the order never flips', () => {
    expect(ids(gameNotes('g', [note('b', at(1)), note('a', at(1))]))).toEqual(['a', 'b'])
  })
})

describe('homeNotes', () => {
  it('has nothing to show for a game with no notes', () => {
    expect(home([])).toEqual({ leftOff: null, recent: [], count: 0 })
  })

  it('puts the newest next-session note on top, and the last two other notes under it', () => {
    expect(home([note('a', at(1)), next('n', at(2)), note('b', at(3)), note('c', at(4))])).toEqual({
      leftOff: 'n',
      recent: ['c', 'b'],
      count: 4,
    })
  })

  it('an older next-session note is an ordinary note', () => {
    expect(home([next('old', at(1)), next('new', at(2))])).toEqual({ leftOff: 'new', recent: ['old'], count: 2 })
  })

  it('done takes it off the top, keeps it as a note, and does not bring back an older one', () => {
    expect(home([next('old', at(1)), next('new', at(2), { doneAt: at(3) })])).toEqual({
      leftOff: null,
      recent: ['new', 'old'],
      count: 2,
    })
  })

  it('a new next-session note after a done one goes on top', () => {
    expect(home([next('done', at(1), { doneAt: at(2) }), next('new', at(3))]).leftOff).toBe('new')
  })

  it('deleting the newest next-session note brings back the one before it', () => {
    expect(home([next('n1', at(1)), next('n2', at(2), { deletedAt: at(3) })]).leftOff).toBe('n1')
  })
})

describe('noteLabel', () => {
  const label = (extra: Partial<LogEntry>) => noteLabel(note('a', at(27), extra), at(28), 'UTC')

  it('says the day, the type if it has one, and whether the step is done', () => {
    expect(label({})).toBe('Sun, Dec 27')
    expect(label({ type: 'planNote' })).toBe('Sun, Dec 27 · Plan note')
    expect(label({ type: 'nextSessionNote' })).toBe('Sun, Dec 27 · Next-session note')
    expect(label({ type: 'nextSessionNote', doneAt: at(28) })).toBe('Sun, Dec 27 · Next-session note · Done')
  })
})
