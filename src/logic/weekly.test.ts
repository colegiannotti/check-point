import { describe, expect, it } from 'vitest'
import type { ClockReading, Game, Playthrough } from './types'
import {
  nextWeeklyDraft,
  readWeeklyDraft,
  weeklyAnswer,
  weeklyChanges,
  weeklyDue,
  weeklyGames,
  weeklyRow,
  withNewSave,
  type WeeklyDraft,
  type WeeklyInput,
} from './weekly'
import { weeklyPlay } from './weeklyPlay'

// 2027-01-03 is a Sunday.
const at = (day: number, hour = 12) => new Date(Date.UTC(2027, 0, day, hour)).toISOString()
const base = (id: string) => ({ id, createdAt: at(1), updatedAt: at(1), deletedAt: null })
const TZ = 'UTC'
const NOW = at(10, 20)

const game = (id: string, extra: Partial<Game> = {}): Game => ({
  ...base(id), title: id.toUpperCase(), coverArtUrl: null, stage: 'playing', upNextPosition: null, releaseDate: null, dayOne: false,
  completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null,
  endless: false, platform: null, ...extra,
})
const run = (gameId: string, extra: Partial<Playthrough> = {}): Playthrough => ({
  ...base(`p-${gameId}`), gameId, platform: null, label: '', startedAt: at(1), endedAt: null, endedOn: null, outcome: null, ...extra,
})
const reading = (id: string, playthroughId: string, takenAt: string, inGameMinutes: number, extra: Partial<ClockReading> = {}): ClockReading => ({
  ...base(id), playthroughId, sessionId: null, inGameMinutes, takenAt, source: 'weekly', ...extra,
})
const input = (parts: Partial<WeeklyInput> = {}): WeeklyInput => ({
  games: [game('b'), game('a')], playthroughs: [run('a'), run('b')], sessions: [], clockReadings: [],
  loggingStyle: 'weekly', weeklyDay: 0, weeklyCheckedAt: null, ...parts,
})
const draft = (fields: WeeklyDraft['fields'], filledAt = NOW): WeeklyDraft => ({ fields, newSaves: [], filledAt })

describe('weeklyDue', () => {
  const due = (checked: string | null, now: string, weeklyDay = 0) => weeklyDue({ weeklyDay, weeklyCheckedAt: checked }, now, TZ)

  it('is due at once when there never was one', () => {
    expect(due(null, at(6))).toBe(true)
  })

  it('comes up on the chosen day and stays until done', () => {
    expect(due(at(3), at(9, 23))).toBe(false)
    expect(due(at(3), at(10, 0))).toBe(true)
    expect(due(at(3), at(13))).toBe(true)
    expect(due(at(10), at(13))).toBe(false)
  })

  it('a late one leaves the next on its own day', () => {
    expect(due(at(6), at(9))).toBe(false)
    expect(due(at(6), at(10))).toBe(true)
  })

  it('one up to two days early counts for the coming day', () => {
    expect(due(at(8), at(10))).toBe(false)
    expect(due(at(7), at(10))).toBe(true)
    expect(due(at(8), at(17))).toBe(true)
  })

  it('goes by the day picked in Settings', () => {
    expect(due(at(3), at(4), 1)).toBe(false) // Sunday counts for Monday
    expect(due(at(5), at(11), 1)).toBe(true)
  })

  it('goes by the local day, not the UTC one', () => {
    // Sunday 03:00 UTC is still Saturday evening in Louisville.
    expect(weeklyDue({ weeklyDay: 0, weeklyCheckedAt: at(3) }, at(10, 3), 'America/New_York')).toBe(false)
    expect(weeklyDue({ weeklyDay: 0, weeklyCheckedAt: at(3) }, at(10, 6), 'America/New_York')).toBe(true)
  })
})

describe('weeklyGames', () => {
  it('lists the games being played, by title, with their last clock time', () => {
    const clockReadings = [reading('r1', 'p-a', at(1), 400), reading('r2', 'p-a', at(3), 505)]
    expect(weeklyGames(input({ clockReadings }), NOW)).toEqual([
      { playthroughId: 'p-a', title: 'A', lastMinutes: 505 },
      { playthroughId: 'p-b', title: 'B', lastMinutes: null },
    ])
  })

  it('leaves out games not being played, logged another way, deleted, or with no open run', () => {
    const ids = (games: Game[], playthroughs = [run('a')]) => weeklyGames(input({ games, playthroughs }), NOW).map((g) => g.playthroughId)
    expect(ids([game('a', { stage: 'onBreak' })])).toEqual([])
    expect(ids([game('a', { loggingStyle: 'startEnd' })])).toEqual([])
    expect(ids([game('a', { deletedAt: at(2) })])).toEqual([])
    expect(ids([game('a')], [run('a', { endedAt: at(2), outcome: 'finished' })])).toEqual([])
    expect(weeklyGames(input({ loggingStyle: 'startEnd', games: [game('a', { loggingStyle: 'weekly' })] }), NOW)).toHaveLength(1)
  })
})

describe('weeklyPlay', () => {
  const play = (clockReadings: ClockReading[], now = NOW, playthroughs = [run('a')]) =>
    weeklyPlay('a', { playthroughs, clockReadings }, now, TZ)

  it('is what the clock gained since the check-in before', () => {
    expect(play([reading('r1', 'p-a', at(3), 505), reading('r2', 'p-a', at(10), 635)])).toEqual({ minutes: 130, span: 'last week' })
  })

  it('counts over a missed check-in, and says so', () => {
    expect(play([reading('r1', 'p-a', at(1, 9), 505), reading('r2', 'p-a', at(15), 815)], at(15))).toEqual({ minutes: 310, span: 'in 2 weeks' })
  })

  it('takes in clock times typed elsewhere since', () => {
    const middle = reading('m', 'p-a', at(6), 600, { source: 'manual' })
    expect(play([reading('r1', 'p-a', at(3), 505), middle, reading('r2', 'p-a', at(10), 635)])?.minutes).toBe(130)
  })

  it('the first check-in counts from the last clock time there was', () => {
    const first = reading('r2', 'p-a', at(10), 635)
    expect(play([reading('m', 'p-a', at(8), 605, { source: 'manual' }), first])).toEqual({ minutes: 30, span: 'since Fri, Jan 8' })
    expect(play([first])).toBeNull()
  })

  it('is gone a week later, and never shows for an older save or other clock times', () => {
    const two = [reading('r1', 'p-a', at(3), 505), reading('r2', 'p-a', at(10), 635)]
    expect(play(two, at(16))).not.toBeNull()
    expect(play(two, at(17))).toBeNull()
    expect(play([reading('r1', 'p-a', at(3), 505), reading('r2', 'p-a', at(10), 30)])).toBeNull()
    expect(play(two.map((r) => ({ ...r, source: 'manual' as const })))).toBeNull()
    expect(play(two.map((r) => ({ ...r, deletedAt: at(10) })))).toBeNull()
  })

  it("goes by the game's own newest check-in, one run at a time", () => {
    const old = [reading('r1', 'p-a', at(3), 5000), reading('x', 'p-b', at(10), 60)]
    const second = [reading('r2', 'p-2', at(3), 10), reading('r3', 'p-2', at(10), 70)]
    expect(play([...old, ...second], NOW, [run('a'), run('a', { id: 'p-2' })])).toEqual({ minutes: 60, span: 'last week' })
  })
})

describe('the draft', () => {
  it('keeps what is typed per game, and goes when everything is cleared', () => {
    const one = nextWeeklyDraft(null, 'p-a', { hours: '10', minutes: '' }, at(10))
    expect(one).toEqual({ fields: { 'p-a': { hours: '10', minutes: '' } }, newSaves: [], filledAt: at(10) })
    const two = nextWeeklyDraft(one, 'p-b', { hours: '1', minutes: '05' }, at(11))
    expect(two?.filledAt).toBe(at(11))
    const back = nextWeeklyDraft(two, 'p-a', { hours: '', minutes: '' }, at(12))
    expect(Object.keys(back!.fields)).toEqual(['p-b'])
    expect(nextWeeklyDraft(back, 'p-b', { hours: '', minutes: '' }, at(12))).toBeNull()
  })

  it('reads back what was stored, and drops what is damaged', () => {
    const d = draft({ 'p-a': { hours: '10', minutes: '35' } })
    expect(readWeeklyDraft(JSON.stringify(d))).toEqual(d)
    expect(readWeeklyDraft(JSON.stringify({ ...d, fields: { ...d.fields, 'p-b': { hours: 3 }, c: null } }))).toEqual(d)
    expect(readWeeklyDraft(JSON.stringify({ fields: d.fields, filledAt: d.filledAt }))).toEqual(d) // from before newSaves
    for (const bad of [null, '{', 'null', '[]', '{"fields":{}}', JSON.stringify({ ...d, filledAt: 'x' }), JSON.stringify({ ...d, fields: null })]) {
      expect(readWeeklyDraft(bad)).toBeNull()
    }
  })
})

describe('weeklyAnswer', () => {
  const clockReadings = [reading('r1', 'p-a', at(3), 505), reading('r2', 'p-b', at(3), 1862)]
  const answer = (fields: WeeklyDraft['fields'], parts: Partial<WeeklyInput> = {}) =>
    weeklyAnswer(input({ clockReadings, ...parts }), draft(fields), NOW)

  it('shows the gain as it is typed, and the total of several', () => {
    const one = answer({ 'p-a': { hours: '10', minutes: '35' } })
    expect(one).toMatchObject({ canSave: true, totalMinutes: null, rows: [{ playthroughId: 'p-a', gain: '+2h 10m', warning: null }, { gain: null }] })
    const both = answer({ 'p-a': { hours: '10', minutes: '35' }, 'p-b': { hours: '31', minutes: '42' } })
    expect(both.rows[1].gain).toBe('+40m')
    expect(both.totalMinutes).toBe(170)
  })

  it('an unchanged clock is no play; a first one is a starting point', () => {
    expect(answer({ 'p-a': { hours: '8', minutes: '25' } }).rows[0].gain).toBe('Not played')
    expect(answer({ 'p-a': { hours: '8', minutes: '25' } }, { clockReadings: [] }).rows[0].gain).toBe('Starting point')
  })

  it('warns about each clock time that looks wrong', () => {
    const { rows } = answer({ 'p-a': { hours: '0', minutes: '30' }, 'p-b': { hours: '310', minutes: '20' } })
    expect(rows[0]).toMatchObject({ gain: 'Lower than last time', warning: expect.stringContaining('Your last clock time was 8:25') })
    expect(rows[1].warning).toContain('Is it a typo?')
  })

  it("can't be saved empty or half typed", () => {
    expect(weeklyAnswer(input({ clockReadings }), null, NOW).canSave).toBe(false)
    expect(answer({ 'p-a': { hours: '10', minutes: '75' }, 'p-b': { hours: '32', minutes: '' } }).canSave).toBe(false)
  })

  it('ignores what was typed for a game no longer on the list', () => {
    expect(answer({ gone: { hours: '9', minutes: '75' } }).canSave).toBe(false)
    expect(answer({ gone: { hours: '9', minutes: '75' }, 'p-a': { hours: '10', minutes: '35' } }).canSave).toBe(true)
  })
})

describe('weeklyChanges', () => {
  it('saves one clock time per game played, all read at one moment', () => {
    const clockReadings = [reading('r1', 'p-a', at(3), 505), reading('r2', 'p-b', at(3), 1862)]
    const typed = draft({ 'p-a': { hours: '10', minutes: '35' }, 'p-b': { hours: '31', minutes: '02' }, gone: { hours: '1', minutes: '' } }, at(10, 19))
    expect(weeklyChanges(input({ clockReadings }), typed, NOW)).toEqual({
      readAt: at(10, 19), clocks: [{ playthroughId: 'p-a', minutes: 635 }],
    })
  })
})

describe('a game started since the last check-in', () => {
  const started = (day: number, parts: Partial<WeeklyInput> = {}) =>
    input({ games: [game('a')], playthroughs: [run('a', { startedAt: at(day) })], weeklyCheckedAt: at(3), ...parts })
  const typed = (newSaves: string[] = [], hours = '5') => ({ ...draft({ 'p-a': { hours, minutes: '00' } }), newSaves })
  const rowOf = (i: WeeklyInput, d: WeeklyDraft) => weeklyAnswer(i, d, NOW).rows[0]

  it('asks whether its save is new, once a clock time is typed', () => {
    expect(rowOf(started(6), typed())).toMatchObject({ asksNewSave: true, newSave: false, gain: 'Starting point' })
    expect(rowOf(started(6), typed([], '0')).asksNewSave).toBe(false)
    expect(weeklyAnswer(started(6), null, NOW).rows[0].asksNewSave).toBe(false)
  })

  it('a new save counts from 0:00', () => {
    expect(rowOf(started(6), typed(['p-a']))).toMatchObject({ newSave: true, gain: '+5h 0m', warning: null })
    expect(weeklyChanges(started(6), typed(['p-a']), NOW).clocks).toEqual([{ playthroughId: 'p-a', minutes: 300, newSave: true }])
    expect(weeklyChanges(started(6), typed(), NOW).clocks).toEqual([{ playthroughId: 'p-a', minutes: 300 }])
  })

  it("warns when a new save couldn't have got that far", () => {
    expect(rowOf(started(10), typed(['p-a'], '30')).warning).toContain('Is it a typo?')
  })

  it("isn't asked about an older run or one with a clock time, whatever the draft says", () => {
    const clockReadings = [reading('r', 'p-a', at(7), 60)]
    for (const i of [started(2), started(6, { clockReadings })]) {
      expect(rowOf(i, typed(['p-a']))).toMatchObject({ asksNewSave: false, newSave: false })
      expect(weeklyChanges(i, typed(['p-a']), NOW).clocks[0]).not.toHaveProperty('newSave')
    }
  })

  it('before the first check-in, a run of the last 7 days is asked about', () => {
    expect(rowOf(started(6, { weeklyCheckedAt: null }), typed()).asksNewSave).toBe(true)
    expect(rowOf(started(2, { weeklyCheckedAt: null }), typed()).asksNewSave).toBe(false)
  })

  it('the draft keeps the answer while typing, and through a reload', () => {
    const on = withNewSave(draft({ 'p-a': { hours: '5', minutes: '' } }), 'p-a', true)
    expect(on.newSaves).toEqual(['p-a'])
    const next = nextWeeklyDraft(on, 'p-a', { hours: '5', minutes: '30' }, NOW)
    expect(next?.newSaves).toEqual(['p-a'])
    expect(readWeeklyDraft(JSON.stringify(next))).toEqual(next)
    expect(withNewSave(on, 'p-a', false).newSaves).toEqual([])
    expect(nextWeeklyDraft({ ...on, fields: { ...on.fields, x: { hours: '1', minutes: '' } } }, 'p-a', { hours: '', minutes: '' }, NOW)?.newSaves).toEqual([])
  })
})

describe('weeklyRow', () => {
  const row = (parts: Partial<WeeklyInput>, d: WeeklyDraft | null = null) => weeklyRow(input(parts), d, NOW, TZ)
  it('shows when a check-in is due, or one is half typed', () => {
    expect(row({ weeklyCheckedAt: at(3) })).toBe('due')
    expect(row({ weeklyCheckedAt: at(10) })).toBeNull()
    expect(row({ weeklyCheckedAt: at(10) }, draft({ 'p-a': { hours: '1', minutes: '' } }))).toBe('unsaved')
  })
  it('never shows when no game is logged weekly', () => {
    expect(row({ loggingStyle: 'startEnd' }, draft({ 'p-a': { hours: '1', minutes: '' } }))).toBeNull()
    expect(row({ games: [] })).toBeNull()
  })
})
