import { describe, expect, it } from 'vitest'
import {
  addGameInput,
  emptyAddGame,
  gameTitleProblem,
  knownPlatforms,
  nextAddGameDraft,
  readAddGameDraft,
  sameTitleText,
  type AddGameDraft,
} from './addGame'
import { EMPTY_PAST, type PastFields } from './pastGame'
import type { Game, Playthrough } from './types'

const T = '2026-12-31T12:00:00.000Z'
const base = (id: string) => ({ id, createdAt: T, updatedAt: T, deletedAt: null })
const game = (title: string, extra: Partial<Game> = {}): Game => ({
  ...base(title), title, coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
  completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null,
  endless: false, platform: null, ...extra,
})
const run = (id: string, platform: string | null, extra: Partial<Playthrough> = {}): Playthrough => ({
  ...base(id), gameId: 'g', platform, label: '', startedAt: T, endedAt: null, endedOn: null, outcome: null, ...extra,
})
const typed = (extra: Partial<AddGameDraft> = {}): AddGameDraft => ({ ...emptyAddGame('backlog'), title: 'Tunic', ...extra })

describe('gameTitleProblem', () => {
  it('wants something to read', () => {
    expect(gameTitleProblem('Tunic')).toBeNull()
    for (const empty of ['', '  ', '\n']) expect(gameTitleProblem(empty)).toMatch(/title/)
  })
})

describe('sameTitleText', () => {
  it('finds the title despite capitals, accents, spaces and punctuation, and says where it is', () => {
    const games = [game('Baldur’s Gate 3', { stage: 'finished' }), game('Pokémon Red')]
    expect(sameTitleText(games, " baldur's gate 3")).toBe('“Baldur’s Gate 3” is already in your library, under Finished.')
    expect(sameTitleText(games, 'POKEMON RED')).toMatch(/Backlog/)
    expect(sameTitleText(games, "Baldur's Gate")).toBeNull()
  })
  it('skips deleted games, and tells titles without letters apart', () => {
    expect(sameTitleText([game('Tunic', { deletedAt: T })], 'Tunic')).toBeNull()
    expect(sameTitleText([game('!!!')], '???')).toBeNull()
    expect(sameTitleText([game('!!!')], '!!!')).not.toBeNull()
  })
})

describe('knownPlatforms', () => {
  it('lists the platforms I use, most used first, one spelling each', () => {
    const games = [game('a', { platform: 'Switch' }), game('b', { platform: 'ps5' }), game('c', { platform: 'Xbox', deletedAt: T })]
    const runs = [run('1', 'PS5'), run('2', 'PS5'), run('3', 'PC'), run('4', 'PC'), run('5', null), run('6', 'Mobile', { deletedAt: T })]
    expect(knownPlatforms(games, runs)).toEqual(['PS5', 'PC', 'Switch'])
  })
})

describe('addGameInput', () => {
  it('needs only a title', () => {
    expect(addGameInput(typed({ title: ' Tunic ' }), [], T)).toEqual({
      input: { title: 'Tunic', platform: null, stage: 'backlog', releaseDate: null, endless: false },
    })
  })
  it('takes every field, with a platform spelled as I already do', () => {
    const draft = typed({ platform: ' ps5 ', stage: 'watchlist', date: { year: '2027', month: '9', day: '' }, endless: true })
    expect(addGameInput(draft, ['PS5'], T)).toEqual({
      input: { title: 'Tunic', platform: 'PS5', stage: 'watchlist', releaseDate: '2027-09', endless: true },
    })
  })
  it('takes a game I already played, needing only how it ended', () => {
    const past = (fields: Partial<PastFields> = {}, extra: Partial<AddGameDraft> = {}) =>
      addGameInput(typed({ stage: 'alreadyPlayed', past: { ...EMPTY_PAST, ...fields }, ...extra }), [], T, 'UTC')
    const nothing = { endedOn: null, minutes: null, tier: null, reviewText: '' }
    const bare = { title: 'Tunic', platform: null, releaseDate: null, endless: false }
    expect(past()).toEqual({ input: { ...bare, stage: 'finished', past: nothing } })
    expect(past({ outcome: 'dropped', ended: { year: '2019', month: '8', day: '' }, hours: '42.5', tier: 'A', review: ' Loved it ' })).toEqual({
      input: { ...bare, stage: 'dropped', past: { endedOn: '2019-08', minutes: 2550, tier: 'A', reviewText: 'Loved it' } },
    })
    // A game with no ending can only be one I'm over, whatever was picked before the switch.
    expect(past({}, { endless: true })).toEqual({ input: { ...bare, endless: true, stage: 'dropped', past: nothing } })
    expect(past({ ended: { year: '2027', month: '', day: '' } })).toEqual({ problem: 'That end date is still to come.' })
    expect(past({ hours: 'many' })).toEqual({ problem: expect.stringMatching(/hours/i) })
  })
  it('leaves out what I typed about the past when I picked another stage', () => {
    const draft = typed({ past: { ...EMPTY_PAST, hours: 'many', review: 'Loved it' } })
    expect(addGameInput(draft, [], T)).toEqual({ input: { title: 'Tunic', platform: null, stage: 'backlog', releaseDate: null, endless: false } })
  })
  it('passes on what is wrong with the title or the date', () => {
    expect(addGameInput(typed({ title: ' ' }), [], T)).toEqual({ problem: expect.stringMatching(/title/) })
    expect(addGameInput(typed({ date: { year: '27', month: '', day: '' } }), [], T)).toEqual({ problem: expect.stringMatching(/four digits/) })
  })
})

describe('the draft', () => {
  it('starts with the first thing I fill in, and ends when the form is empty again', () => {
    const empty = emptyAddGame('upNext')
    const next = (now: AddGameDraft, change: Partial<AddGameDraft>) => nextAddGameDraft(now, change, empty)
    const started = next(empty, { title: 'T' })
    expect(started).toEqual({ ...empty, title: 'T' })
    expect(next(started!, { title: '' })).toBeNull()
    expect(next(empty, { stage: 'playing' })).toEqual({ ...empty, stage: 'playing' })
    expect(next({ ...empty, stage: 'playing' }, { stage: 'upNext' })).toBeNull()
    expect(next(empty, { endless: true })).toEqual({ ...empty, endless: true })
  })
  it('reads back what was stored, and nothing from a damaged one', () => {
    const draft = typed({ stage: 'playing', date: { year: '2027', month: '9', day: '4' }, endless: true, platform: 'PC' })
    expect(readAddGameDraft(JSON.stringify(draft))).toEqual(draft)
    const { past: _, ...older } = draft // written before P4a.11
    expect(readAddGameDraft(JSON.stringify(older))).toEqual(draft)
    const past = { ...draft, stage: 'alreadyPlayed', past: { ...EMPTY_PAST, tier: 'S', outcome: 'dropped' } }
    expect(readAddGameDraft(JSON.stringify(past))).toEqual(past)
    expect(readAddGameDraft(JSON.stringify({ ...past, past: { ...past.past, tier: 'Z' } }))).toBeNull()
    for (const bad of [null, '', 'null', '[]', '{"title":1}', JSON.stringify({ ...draft, stage: 'finished' }), JSON.stringify({ ...draft, date: null })])
      expect(readAddGameDraft(bad), String(bad)).toBeNull()
  })
})
