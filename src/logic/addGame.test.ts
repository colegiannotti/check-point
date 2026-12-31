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
import type { Game, Playthrough } from './types'

const T = '2026-12-31T12:00:00.000Z'
const base = (id: string) => ({ id, createdAt: T, updatedAt: T, deletedAt: null })
const game = (title: string, extra: Partial<Game> = {}): Game => ({
  ...base(title), title, coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
  completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null,
  endless: false, platform: null, ...extra,
})
const run = (id: string, platform: string | null, extra: Partial<Playthrough> = {}): Playthrough => ({
  ...base(id), gameId: 'g', platform, label: '', startedAt: T, endedAt: null, outcome: null, ...extra,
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
    expect(addGameInput(typed({ title: ' Tunic ' }), [])).toEqual({
      input: { title: 'Tunic', platform: null, stage: 'backlog', releaseDate: null, endless: false },
    })
  })
  it('takes every field, with a platform spelled as I already do', () => {
    const draft = typed({ platform: ' ps5 ', stage: 'watchlist', date: { year: '2027', month: '9', day: '' }, endless: true })
    expect(addGameInput(draft, ['PS5'])).toEqual({
      input: { title: 'Tunic', platform: 'PS5', stage: 'watchlist', releaseDate: '2027-09', endless: true },
    })
  })
  it('passes on what is wrong with the title or the date', () => {
    expect(addGameInput(typed({ title: ' ' }), [])).toEqual({ problem: expect.stringMatching(/title/) })
    expect(addGameInput(typed({ date: { year: '27', month: '', day: '' } }), [])).toEqual({ problem: expect.stringMatching(/four digits/) })
  })
})

describe('the draft', () => {
  it('starts with the first thing I fill in, and ends when the form is empty again', () => {
    const empty = emptyAddGame('upNext')
    const next = (now: AddGameDraft, change: Partial<AddGameDraft>) => nextAddGameDraft(now, change, 'upNext')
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
    for (const bad of [null, '', 'null', '[]', '{"title":1}', JSON.stringify({ ...draft, stage: 'finished' }), JSON.stringify({ ...draft, date: null })])
      expect(readAddGameDraft(bad), String(bad)).toBeNull()
  })
})
