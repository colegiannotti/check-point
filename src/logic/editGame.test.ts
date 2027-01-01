import { describe, expect, it } from 'vitest'
import { alsoDeletes, editableGame, editGameChanges, nextEditGameDraft, readEditGameDraft, savedGameForm, type EditGameForm, type EditGameInput } from './editGame'
import type { ClockReading, Game, Playthrough } from './types'

const ADDED = '2026-12-30T12:00:00.000Z'
const NOW = '2027-01-01T12:00:00.000Z'
const base = (id: string) => ({ id, createdAt: ADDED, updatedAt: ADDED, deletedAt: null })
const game = (extra: Partial<Game> = {}): Game => ({
  ...base('g'), title: 'Lies of P', coverArtUrl: null, stage: 'finished', upNextPosition: null, releaseDate: '2023-09', dayOne: false,
  completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: 'Perfect.', tier: null, loggingStyle: null,
  endless: false, platform: null, ...extra,
})
const run = (extra: Partial<Playthrough> = {}): Playthrough => ({
  ...base('p'), gameId: 'g', platform: 'PS5', label: '', startedAt: '2024-09-07T16:00:00.000Z', endedAt: '2024-10-22T16:00:00.000Z',
  endedOn: null, outcome: 'finished', ...extra,
})
const reading = (id: string, extra: Partial<ClockReading> = {}): ClockReading => ({
  ...base(id), playthroughId: 'p', sessionId: null, inGameMinutes: 2550, takenAt: ADDED, source: 'manual', ...extra,
})
const session = { ...base('s'), playthroughId: 'p', startedAt: ADDED, endedAt: ADDED, endState: 'known' as const, stillPlayingAt: null }
const input = (g: Game, runs: Playthrough[] = [], extra: Partial<EditGameInput> = {}): EditGameInput => ({
  games: [g], playthroughs: runs, sessions: [], clockReadings: [], entries: [], ...extra,
})
const open = (...args: Parameters<typeof input>) => editableGame('g', input(...args))!
const form = (editable = open(game(), [run()])) => savedGameForm(editable, 'UTC')
const changes = (change: Partial<EditGameForm>, editable = open(game(), [run()])) =>
  editGameChanges(editable, { ...form(editable), ...change }, ['PS5', 'PC'], NOW, 'UTC')

describe('the form for a saved game', () => {
  it('shows what is stored, with how a game from my tracker ended', () => {
    expect(form()).toEqual({
      title: 'Lies of P', platform: 'PS5', date: { year: '2023', month: '9', day: '' }, endless: false,
      past: { outcome: 'finished', ended: { year: '2024', month: '10', day: '22' }, hours: '', tier: null, review: 'Perfect.' },
    })
  })
  it('asks nothing about the end for a game that is waiting, being played, or ended in the app', () => {
    expect(form(open(game({ stage: 'backlog', platform: 'PC' }))).past).toBeNull()
    expect(form(open(game({ stage: 'upNext' }), [run()])).past).toBeNull()
    expect(form(open(game({ stage: 'playing' }), [run({ endedAt: null, outcome: null })])).past).toBeNull()
    expect(form(open(game(), [run({ endedAt: NOW })])).past).toBeNull()
  })
  it('is null for a deleted game', () => {
    expect(editableGame('g', input(game({ deletedAt: ADDED })))).toBeNull()
  })
})

describe('hours on a past game', () => {
  it('can change while they are the only thing known about its playtime', () => {
    const one = open(game(), [run()], { clockReadings: [reading('r')] })
    expect(one.hours).toEqual({ readingId: 'r', minutes: 2550 })
    expect(form(one).past?.hours).toBe('42.5')
    expect(open(game(), [run()]).hours).toEqual({ readingId: null, minutes: null })
  })
  it('cannot replace sessions or several clock times', () => {
    expect(open(game(), [run()], { clockReadings: [reading('r'), reading('q')] }).hours).toBeNull()
    expect(open(game(), [run()], { clockReadings: [reading('r')], sessions: [session] }).hours).toBeNull()
  })
})

describe('what Save sends', () => {
  it('is null when nothing changed', () => {
    expect(changes({})).toEqual({ changes: null })
    expect(changes({ title: ' Lies of P ' })).toEqual({ changes: null })
  })
  it('is only what changed, so an exact end stays exact', () => {
    expect(changes({ title: 'Lies of P 2', platform: 'pc', date: { year: '', month: '', day: '' }, endless: true })).toEqual({
      changes: { title: 'Lies of P 2', platform: 'PC', releaseDate: null, endless: true },
    })
    expect(changes({ past: { ...form().past!, tier: 'S', hours: '60', review: '' } })).toEqual({
      changes: { past: { tier: 'S', minutes: 3600, reviewText: '' } },
    })
    expect(changes({ past: { ...form().past!, outcome: 'dropped', ended: { year: '2024', month: '', day: '' } } })).toEqual({
      changes: { past: { outcome: 'dropped', endedOn: '2024' } },
    })
  })
  it('passes on what is wrong, also an end before the known start', () => {
    expect(changes({ title: '' })).toEqual({ problem: expect.stringMatching(/title/) })
    expect(changes({ past: { ...form().past!, ended: { year: '2023', month: '', day: '' } } })).toEqual({ problem: expect.stringMatching(/before you started/) })
  })
})

describe('the draft', () => {
  it('is kept while it differs from what is saved', () => {
    const saved = form()
    expect(nextEditGameDraft(saved, { ...saved, title: 'x' })).toEqual({ ...saved, title: 'x' })
    expect(nextEditGameDraft(saved, { ...saved })).toBeNull()
  })
  it('reads back what was stored, and nothing from a damaged one', () => {
    for (const good of [form(), form(open(game({ stage: 'backlog' })))]) expect(readEditGameDraft(JSON.stringify(good))).toEqual(good)
    for (const bad of [null, '', '[]', JSON.stringify({ ...form(), past: {} }), JSON.stringify({ ...form(), title: 1 })]) expect(readEditGameDraft(bad)).toBeNull()
  })
})

describe('alsoDeletes', () => {
  it('counts what goes with the game', () => {
    const note = { ...base('e'), gameId: 'g', playthroughId: null, sessionId: null, loggedAt: ADDED, text: 'x', type: null, doneAt: null }
    expect(alsoDeletes('g', input(game(), [run()]))).toBeNull()
    expect(alsoDeletes('g', input(game(), [run()], { entries: [note], sessions: [session, { ...session, id: 's2' }], clockReadings: [reading('r')] })))
      .toBe('Also deletes its 1 note, 2 sessions and 1 clock time.')
  })
})
