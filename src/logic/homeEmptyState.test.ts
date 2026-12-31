import { describe, expect, it } from 'vitest'
import { homeEmptyState } from './homeEmptyState'
import type { Game, LifecycleStage } from './types'

const T0 = '2026-12-01T00:00:00.000Z'

function game(id: string, stage: LifecycleStage, upNextPosition: number | null, extra: Partial<Game> = {}): Game {
  return {
    id,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    title: `Title ${id}`,
    coverArtUrl: null,
    stage,
    upNextPosition,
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

describe('homeEmptyState', () => {
  it('offers the up-next game with the lowest position', () => {
    const games = [game('a', 'upNext', 3), game('b', 'upNext', 1, { coverArtUrl: 'b.jpg' }), game('c', 'upNext', 2)]
    expect(homeEmptyState(games)).toEqual({ kind: 'upNext', gameId: 'b', title: 'Title b', coverArtUrl: 'b.jpg' })
  })

  it('compares positions as numbers, not text (2.5 before 10)', () => {
    const games = [game('a', 'upNext', 10), game('b', 'upNext', 2.5)]
    expect(homeEmptyState(games)).toMatchObject({ kind: 'upNext', gameId: 'b' })
  })

  it('ignores games in other stages, even with a leftover position', () => {
    const games = [game('a', 'backlog', 0), game('b', 'finished', 0), game('c', 'upNext', 5)]
    expect(homeEmptyState(games)).toMatchObject({ kind: 'upNext', gameId: 'c' })
  })

  it('skips deleted games', () => {
    const games = [game('a', 'upNext', 1, { deletedAt: T0 }), game('b', 'upNext', 2)]
    expect(homeEmptyState(games)).toMatchObject({ kind: 'upNext', gameId: 'b' })
  })

  it('puts an up-next game with no position after the numbered ones', () => {
    const games = [game('a', 'upNext', null), game('b', 'upNext', 7)]
    expect(homeEmptyState(games)).toMatchObject({ kind: 'upNext', gameId: 'b' })
    expect(homeEmptyState([game('a', 'upNext', null)])).toMatchObject({ kind: 'upNext', gameId: 'a' })
  })

  it('breaks a tie on position with the lower game id', () => {
    const games = [game('b', 'upNext', 1), game('a', 'upNext', 1)]
    expect(homeEmptyState(games)).toMatchObject({ kind: 'upNext', gameId: 'a' })
  })

  it('asks to add a game when the queue is empty', () => {
    expect(homeEmptyState([])).toEqual({ kind: 'addGame' })
    expect(homeEmptyState([game('a', 'backlog', null), game('b', 'upNext', 1, { deletedAt: T0 })])).toEqual({
      kind: 'addGame',
    })
  })
})
