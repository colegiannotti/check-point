import { describe, expect, it } from 'vitest'
import { asksToContinue, planEnd, planPlaceInQueue, planPlay, planShelve, stageLabel, stageMoves, upNextQueue } from './stages'
import { LIFECYCLE_STAGES, type Game, type LifecycleStage, type Playthrough } from './types'

const T0 = '2026-12-01T00:00:00.000Z'
const T1 = '2026-12-10T00:00:00.000Z'
const NOW = '2026-12-20T12:00:00.000Z'
const base = (id: string) => ({ id, createdAt: T0, updatedAt: T0, deletedAt: null })

function game(stage: LifecycleStage, extra: Partial<Game> = {}): Game {
  return {
    ...base('g'),
    title: 'Game',
    coverArtUrl: null,
    stage,
    upNextPosition: stage === 'upNext' ? 1 : null,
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

function run(id: string, extra: Partial<Playthrough> = {}): Playthrough {
  return { ...base(id), gameId: 'g', platform: 'PS5', label: '', startedAt: T0, endedAt: null, endedOn: null, outcome: null, ...extra }
}
const dropped = (id: string, endedAt = T0) => run(id, { endedAt, outcome: 'dropped' })
const finished = (id: string, endedAt = T0) => run(id, { endedAt, outcome: 'finished' })
const newRun = { gameId: 'g', platform: null, label: '', startedAt: NOW, endedAt: null, endedOn: null, outcome: null }

describe('stageMoves', () => {
  it('lists where a game can go from each stage', () => {
    const table = Object.fromEntries(LIFECYCLE_STAGES.map((s) => [s, stageMoves(game(s), [])]))
    expect(table).toEqual({
      watchlist: ['playing', 'upNext', 'backlog'],
      backlog: ['playing', 'upNext', 'watchlist'],
      upNext: ['playing', 'backlog', 'watchlist'],
      playing: ['onBreak', 'finished', 'dropped', 'upNext', 'backlog'],
      onBreak: ['playing', 'finished', 'dropped', 'upNext', 'backlog'],
      finished: ['playing', 'upNext', 'backlog'],
      dropped: ['playing', 'upNext', 'backlog'],
    })
  })

  it('never offers finished for an endless game', () => {
    expect(stageMoves(game('playing', { endless: true }), [])).toEqual(['onBreak', 'dropped', 'upNext', 'backlog'])
    expect(stageMoves(game('onBreak', { endless: true }), [])).toEqual(['playing', 'dropped', 'upNext', 'backlog'])
  })

  it('lets me drop a started game straight from the backlog or the queue', () => {
    expect(stageMoves(game('backlog'), [run('p')])).toContain('dropped')
    expect(stageMoves(game('upNext'), [run('p')])).toContain('dropped')
    expect(stageMoves(game('backlog'), [finished('p')])).not.toContain('dropped')
    expect(stageMoves(game('backlog'), [run('p', { gameId: 'other' })])).not.toContain('dropped')
  })

  it('offers nothing for a deleted game', () => {
    expect(stageMoves(game('playing', { deletedAt: T0 }), [])).toEqual([])
  })
})

describe('stageLabel', () => {
  it('calls a dropped endless game Retired', () => {
    expect(stageLabel(game('dropped'))).toBe('Dropped')
    expect(stageLabel(game('dropped', { endless: true }))).toBe('Retired')
    expect(stageLabel(game('onBreak', { endless: true }))).toBe('On break')
    expect(stageLabel(game('upNext'))).toBe('Up next')
  })
})

describe('planPlay', () => {
  const plan = (g: Game, runs: Playthrough[], resume?: 'continue' | 'startOver') => planPlay(g, runs, NOW, resume)

  it('moves an up-next game to playing, clears its queue place and opens a playthrough', () => {
    expect(plan(game('upNext'), [])).toEqual({
      gameChanges: { stage: 'playing', upNextPosition: null },
      reopenId: null,
      newPlaythrough: newRun,
    })
  })

  it('also starts a game from the backlog or watchlist', () => {
    expect(plan(game('backlog'), []).gameChanges.stage).toBe('playing')
    expect(plan(game('watchlist'), []).gameChanges.stage).toBe('playing')
  })

  it('goes on with the open playthrough after a break', () => {
    expect(plan(game('onBreak'), [finished('old'), run('p')])).toMatchObject({ reopenId: null, newPlaythrough: null })
  })

  it('opens a new playthrough to replay a finished game', () => {
    expect(plan(game('finished'), [finished('p')])).toMatchObject({ reopenId: null, newPlaythrough: newRun })
  })

  it("ignores deleted playthroughs and other games' playthroughs", () => {
    const runs = [run('p', { deletedAt: T0 }), run('q', { gameId: 'other' })]
    expect(plan(game('upNext'), runs).newPlaythrough).toEqual(newRun)
  })

  it('after a drop, needs to know: continue or start over', () => {
    const runs = [dropped('first', T0), dropped('last', T1)]
    expect(() => plan(game('dropped'), runs)).toThrow(/continue.*start over/)
    expect(plan(game('dropped'), runs, 'continue')).toMatchObject({ reopenId: 'last', newPlaythrough: null })
    expect(plan(game('dropped'), runs, 'startOver')).toMatchObject({ reopenId: null, newPlaythrough: newRun })
  })

  it('still asks when the dropped game was queued first', () => {
    expect(() => plan(game('upNext'), [dropped('p')])).toThrow(/continue.*start over/)
  })

  it('asks about the latest playthrough only', () => {
    expect(asksToContinue(game('dropped'), [finished('a', T0), dropped('b', T1)])).toBe(true)
    expect(asksToContinue(game('upNext'), [dropped('a', T0), finished('b', T1)])).toBe(false)
    expect(asksToContinue(game('onBreak'), [dropped('a', T1), run('b')])).toBe(false)
    expect(asksToContinue(game('dropped'), [])).toBe(false)
  })

  it('knows a past run is over though its end time is unknown', () => {
    const past = run('p', { startedAt: null, endedOn: '2019', outcome: 'dropped' })
    expect(stageMoves(game('dropped'), [past])).toEqual(['playing', 'upNext', 'backlog'])
    expect(asksToContinue(game('dropped'), [past])).toBe(true)
    expect(planPlay(game('dropped'), [past], NOW, 'continue')).toMatchObject({ reopenId: 'p', newPlaythrough: null })
    expect(asksToContinue(game('finished'), [past, finished('q')])).toBe(false)
    expect(planPlay(game('finished'), [run('p', { startedAt: null, outcome: 'finished' })], NOW).newPlaythrough).toEqual(newRun)
  })

  it('refuses a deleted game and one already playing', () => {
    expect(() => plan(game('upNext', { deletedAt: T0 }), [])).toThrow(/deleted/)
    expect(() => plan(game('playing'), [run('p')])).toThrow(/Playing/)
  })
})

describe('planEnd', () => {
  it('finishing or dropping closes the open playthrough with that outcome', () => {
    for (const outcome of ['finished', 'dropped'] as const) {
      expect(planEnd(game('playing'), [finished('old'), run('p')], NOW, outcome)).toEqual({
        gameChanges: { stage: outcome, upNextPosition: null },
        endRunIds: ['p'],
        runChanges: { endedAt: NOW, outcome },
        stops: true,
      })
    }
  })

  it('refuses to finish an endless game, but not to retire it', () => {
    const endless = game('playing', { endless: true })
    expect(() => planEnd(endless, [run('p')], NOW, 'finished')).toThrow(/endless/)
    expect(planEnd(endless, [run('p')], NOW, 'dropped').gameChanges.stage).toBe('dropped')
  })

  it('refuses a game that was never started', () => {
    expect(() => planEnd(game('backlog'), [], NOW, 'finished')).toThrow(/Backlog/)
    expect(() => planEnd(game('backlog'), [], NOW, 'dropped')).toThrow(/Backlog/)
  })
})

describe('planShelve', () => {
  it('a break keeps the playthrough open and counts as stopping', () => {
    expect(planShelve(game('playing'), [run('p')], [], 'onBreak')).toEqual({
      gameChanges: { stage: 'onBreak', upNextPosition: null },
      queueChanges: [],
      stops: true,
    })
  })

  it('counts as stopping only when leaving Playing', () => {
    expect(planShelve(game('playing'), [], [], 'backlog').stops).toBe(true)
    expect(planShelve(game('onBreak'), [], [], 'backlog').stops).toBe(false)
  })

  it('a queued game joins the end, and leaving the queue clears its place', () => {
    const queue = [game('upNext', { id: 'a', upNextPosition: 1 }), game('upNext', { id: 'b', upNextPosition: 2.5 })]
    expect(planShelve(game('finished'), [], queue, 'upNext').gameChanges).toEqual({ stage: 'upNext', upNextPosition: 3.5 })
    expect(planShelve(game('upNext'), [], [], 'backlog').gameChanges).toEqual({ stage: 'backlog', upNextPosition: null })
  })

  it('refuses a break for a game I am not playing', () => {
    expect(() => planShelve(game('backlog'), [], [], 'onBreak')).toThrow(/Backlog/)
  })
})

describe('planPlaceInQueue', () => {
  const q = (...positions: (number | null)[]) =>
    positions.map((upNextPosition, i) => game('upNext', { id: 'abcdef'[i], upNextPosition }))
  /** The order after the changes, by id. */
  const orderAfter = (games: Game[], id: string, index: number) => {
    const changes = new Map(planPlaceInQueue(games, id, index).map((c) => [c.id, c.upNextPosition]))
    return upNextQueue(games.map((g) => ({ ...g, upNextPosition: changes.get(g.id) ?? g.upNextPosition })))
      .map((g) => g.id)
      .join('')
  }

  it('moves one game and leaves the others alone', () => {
    expect(planPlaceInQueue(q(1, 2, 3), 'c', 1)).toEqual([{ id: 'c', upNextPosition: 1.5 }])
    expect(planPlaceInQueue(q(1, 2, 3), 'c', 0)).toEqual([{ id: 'c', upNextPosition: 0 }])
    expect(planPlaceInQueue(q(1, 2, 3), 'a', 2)).toEqual([{ id: 'a', upNextPosition: 4 }])
  })

  it('puts the game where I asked, from every place to every place', () => {
    for (const positions of [[1, 2, 3, 4], [null, null, 1, null], [2, 2, 2, 2]]) {
      const games = q(...positions)
      for (const { id } of games) {
        for (let index = 0; index < 4; index++) {
          const rest = upNextQueue(games).map((g) => g.id).filter((other) => other !== id)
          rest.splice(index, 0, id)
          expect(orderAfter(games, id, index), `${positions} ${id}→${index}`).toBe(rest.join(''))
        }
      }
    }
  })

  it('renumbers when there is no number left between two games', () => {
    const games = q(1, 1 + Number.EPSILON, 5)
    expect(orderAfter(games, 'c', 1)).toBe('acb')
  })

  it('treats a place outside the queue as the nearest end', () => {
    expect(orderAfter(q(1, 2, 3), 'a', 99)).toBe('bca')
    expect(orderAfter(q(1, 2, 3), 'c', -5)).toBe('cab')
  })

  it('refuses a game that is not up next', () => {
    expect(() => planPlaceInQueue([...q(1), game('backlog')], 'g', 0)).toThrow(/up next/)
  })
})

describe('platform of a new playthrough', () => {
  it('is the one planned on the game; an open one keeps its own', () => {
    expect(planPlay(game('backlog', { platform: 'PS5' }), [], NOW).newPlaythrough?.platform).toBe('PS5')
    expect(planPlay(game('backlog'), [], NOW).newPlaythrough?.platform).toBeNull()
  })
})
