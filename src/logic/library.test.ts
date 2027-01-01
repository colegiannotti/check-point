import { describe, expect, it } from 'vitest'
import { libraryMenu, libraryView, type LibraryFilter, type LibraryInput } from './library'
import type { ClockReading, Game, LifecycleStage, Playthrough } from './types'

const T0 = '2026-12-01T00:00:00.000Z'
const NOW = '2026-12-20T12:00:00.000Z'
const base = (id: string) => ({ id, createdAt: T0, updatedAt: T0, deletedAt: null })

function game(title: string, stage: LifecycleStage, extra: Partial<Game> = {}): Game {
  return {
    ...base(title),
    title,
    coverArtUrl: null,
    stage,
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

const run = (id: string, gameId: string, extra: Partial<Playthrough> = {}): Playthrough => ({
  ...base(id), gameId, platform: 'PS5', label: '', startedAt: T0, endedAt: null, endedOn: null, outcome: null, ...extra,
})

const input = (games: Game[], extra: Partial<LibraryInput> = {}): LibraryInput => ({
  games, playthroughs: [], sessions: [], clockReadings: [], pinnedGameId: null, ...extra,
})

const view = (data: LibraryInput, filter: LibraryFilter = 'all', search = '') => libraryView(data, { filter, search }, NOW)
/** { group label: titles } */
const shown = (v: ReturnType<typeof libraryView>) =>
  Object.fromEntries(v.groups.map((g) => [g.label, g.rows.map((r) => r.title)]))

const mixed = input([
  game('Soma', 'dropped'),
  game('Balatro', 'onBreak', { endless: true }),
  game('Mobile Legends', 'dropped', { endless: true }),
  game('Elden Ring', 'finished'),
  game('Rocket League', 'playing', { endless: true }),
  game('Silksong', 'playing'),
  game('Nioh 2', 'backlog'),
  game('Gone', 'playing', { deletedAt: T0 }),
])

describe('libraryView', () => {
  it('groups games by stage, playing first, and leaves out deleted ones', () => {
    expect(Object.entries(shown(view(mixed)))).toEqual([
      ['Playing', ['Rocket League', 'Silksong']],
      ['On break', ['Balatro']],
      ['Backlog', ['Nioh 2']],
      ['Finished', ['Elden Ring']],
      ['Dropped', ['Mobile Legends', 'Soma']],
    ])
  })

  it('offers a filter for each stage that has games, with its count', () => {
    expect(view(mixed).filters.map((f) => `${f.label} ${f.count}`)).toEqual([
      'All 7', 'Playing 2', 'On break 1', 'Endless 2', 'Backlog 1', 'Finished 1', 'Dropped 2',
    ])
  })

  it('keeps the chosen filter when its last game has moved away', () => {
    const v = view(mixed, 'upNext')
    expect(v.filters).toContainEqual({ filter: 'upNext', label: 'Up next', count: 0 })
    expect(v.groups).toEqual([])
  })

  it('shows one stage', () => {
    expect(shown(view(mixed, 'dropped'))).toEqual({ Dropped: ['Mobile Legends', 'Soma'] })
  })

  it('shows endless games I could pick up again, not the retired ones', () => {
    expect(shown(view(mixed, 'endless'))).toEqual({ Playing: ['Rocket League'], 'On break': ['Balatro'] })
  })

  it('names a retired game, because its group says Dropped', () => {
    const rows = view(mixed, 'dropped').groups[0].rows
    expect(rows.map((r) => r.tag)).toEqual(['Retired', null])
    expect(view(mixed, 'playing').groups[0].rows.map((r) => r.tag)).toEqual(['Endless', null])
  })

  it('keeps up next in queue order; the rest goes by title, whatever its capitals', () => {
    const v = view(input([
      game('Alpha', 'upNext', { upNextPosition: 2 }),
      game('Zeta', 'upNext', { upNextPosition: 1 }),
      game('beta', 'backlog'),
      game('Gamma', 'backlog'),
      game('Alan Wake', 'backlog'),
    ]))
    expect(shown(v)).toEqual({ 'Up next': ['Zeta', 'Alpha'], Backlog: ['Alan Wake', 'beta', 'Gamma'] })
  })

  it('tells platform, release year and playtime, and leaves out what it lacks', () => {
    const reading: ClockReading = {
      ...base('r'), playthroughId: 'p2', sessionId: null, inGameMinutes: 125, takenAt: T0, source: 'manual',
    }
    const v = view(input([game('A', 'playing', { releaseDate: '2024-05-29' }), game('B', 'playing')], {
      playthroughs: [
        run('p1', 'A', { platform: 'PC', startedAt: '2025-01-01T00:00:00.000Z' }),
        run('p2', 'A'),
        run('p3', 'A', { platform: null, startedAt: '2026-12-05T00:00:00.000Z' }),
      ],
      clockReadings: [reading],
    }))
    expect(v.groups[0].rows.map((r) => r.details)).toEqual(['PS5 · 2024 · 2h 5m', ''])
  })

  it('marks the pinned game, but not one whose pin no longer counts', () => {
    const pinned = (id: string) =>
      view({ ...mixed, pinnedGameId: id }).groups.flatMap((g) => g.rows).filter((r) => r.pinned).map((r) => r.title)
    expect(pinned('Silksong')).toEqual(['Silksong'])
    expect(pinned('Elden Ring')).toEqual([])
  })
})

describe('library search', () => {
  const games = input([
    game('Marvel’s Spider-Man', 'finished'),
    game("Marvel's Guardians of the Galaxy", 'dropped'),
    game('Pokémon Red', 'backlog'),
    game('Final Fantasy VII', 'playing'),
  ])
  const titles = (search: string, filter: LibraryFilter = 'all') =>
    view(games, filter, search).groups.flatMap((g) => g.rows.map((r) => r.title))

  it('ignores capitals, accents, punctuation and the iPhone’s curly apostrophe', () => {
    expect(titles('marvel’s g')).toEqual(["Marvel's Guardians of the Galaxy"])
    expect(titles("marvel's spider man")).toEqual(['Marvel’s Spider-Man'])
    expect(titles('spiderman')).toEqual(['Marvel’s Spider-Man'])
    expect(titles('POKEMON')).toEqual(['Pokémon Red'])
  })

  it('finds words in any place', () => {
    expect(titles(' final vii ')).toEqual(['Final Fantasy VII'])
    expect(titles('zelda')).toEqual([])
  })

  it('searches inside the chosen filter and leaves the counts alone', () => {
    expect(titles('marvel', 'dropped')).toEqual(["Marvel's Guardians of the Galaxy"])
    expect(view(games, 'all', 'zelda').filters[0].count).toBe(4)
  })
})

describe('libraryMenu', () => {
  it('offers the allowed moves by name, the endless switch and the pin', () => {
    const g = game('Balatro', 'playing', { endless: true })
    expect(libraryMenu(g, [], null)).toEqual({
      stage: 'Playing',
      moves: [
        { to: 'onBreak', label: 'On break', asks: false },
        { to: 'dropped', label: 'Retired', asks: false },
        { to: 'upNext', label: 'Up next', asks: false },
        { to: 'backlog', label: 'Backlog', asks: false },
      ],
      endless: true,
      pin: 'pin',
    })
    expect(libraryMenu(g, [], 'Balatro').pin).toBe('unpin')
  })

  it('has no pin for a game that has ended', () => {
    expect(libraryMenu(game('A', 'finished'), [], null).pin).toBeNull()
    expect(libraryMenu(game('A', 'dropped'), [], 'A').pin).toBeNull()
  })

  it('says when playing has to ask about the old save', () => {
    const old = run('p', 'A', { endedAt: T0, outcome: 'dropped' })
    expect(libraryMenu(game('A', 'dropped'), [old], null).moves[0]).toEqual({ to: 'playing', label: 'Playing', asks: true })
  })
})

describe('reordering Up next', () => {
  const queue = input([
    game('Hades', 'upNext', { upNextPosition: 1, endless: true }),
    game('Hollow Knight', 'upNext', { upNextPosition: 2, endless: true }),
    game('Nioh 2', 'backlog'),
    game('Nioh 3', 'backlog'),
  ])
  const reorderable = (data: LibraryInput, filter?: LibraryFilter, search?: string) =>
    view(data, filter, search).groups.filter((g) => g.canReorder).map((g) => g.stage)

  it('works in All and in Up next, and on no other group', () => {
    expect(reorderable(queue)).toEqual(['upNext'])
    expect(reorderable(queue, 'upNext')).toEqual(['upNext'])
    expect(reorderable(queue, 'backlog')).toEqual([])
  })

  it('is off while other queued games may be hidden: searching, or in Endless', () => {
    expect(reorderable(queue, 'all', 'h')).toEqual([])
    expect(reorderable(queue, 'endless')).toEqual([])
    expect(reorderable(queue, 'all', '  ')).toEqual(['upNext'])
  })

  it('needs two games', () => {
    expect(reorderable(input([game('Hades', 'upNext')]))).toEqual([])
  })
})

it('shows the platform a waiting game is planned for, over one I played it on before', () => {
  const old = run('p', 'Tunic', { platform: 'PS4', endedOn: '2019', outcome: 'finished' })
  const details = (stage: LifecycleStage, platform: string | null) =>
    view(input([game('Tunic', stage, { platform })], { playthroughs: [old] })).groups[0].rows[0].details
  expect(details('upNext', 'PC')).toBe('PC')
  expect(details('upNext', null)).toBe('PS4')
  expect(details('finished', 'PC')).toBe('PS4')
})

it('shows the platform I planned until there is one I played on', () => {
  const planned = game('Tunic', 'backlog', { platform: 'PC' })
  const details = (playthroughs: Playthrough[]) =>
    libraryView({ games: [planned], playthroughs, sessions: [], clockReadings: [], pinnedGameId: null }, { filter: 'all', search: '' }, NOW)
      .groups[0].rows[0].details
  expect(details([])).toBe('PC')
  expect(details([run('p', 'Tunic')])).toBe('PS5')
})
