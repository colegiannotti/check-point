import { describe, expect, it } from 'vitest'
import { planStartPlaying } from './startPlaying'
import type { Game, LifecycleStage, Playthrough } from './types'

const T0 = '2026-12-01T00:00:00.000Z'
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
    ...extra,
  }
}

function playthrough(id: string, extra: Partial<Playthrough> = {}): Playthrough {
  return { ...base(id), gameId: 'g', platform: 'PS5', label: '', startedAt: T0, endedAt: null, outcome: null, ...extra }
}

describe('planStartPlaying', () => {
  it('moves an up-next game to playing, clears its queue place and opens a playthrough', () => {
    expect(planStartPlaying(game('upNext'), [], NOW)).toEqual({
      gameChanges: { stage: 'playing', upNextPosition: null },
      newPlaythrough: { gameId: 'g', platform: null, label: '', startedAt: NOW, endedAt: null, outcome: null },
    })
  })

  it('also starts a game from the backlog or watchlist', () => {
    expect(planStartPlaying(game('backlog'), [], NOW).gameChanges.stage).toBe('playing')
    expect(planStartPlaying(game('watchlist'), [], NOW).gameChanges.stage).toBe('playing')
  })

  it('keeps using an open playthrough instead of opening a second one', () => {
    expect(planStartPlaying(game('upNext'), [playthrough('p')], NOW).newPlaythrough).toBeNull()
  })

  it('opens a new playthrough when the old ones ended (a replay)', () => {
    const old = playthrough('p', { endedAt: T0, outcome: 'finished' })
    expect(planStartPlaying(game('upNext'), [old], NOW).newPlaythrough).not.toBeNull()
  })

  it("ignores deleted playthroughs and other games' playthroughs", () => {
    const deleted = playthrough('p', { deletedAt: T0 })
    const other = playthrough('q', { gameId: 'other' })
    expect(planStartPlaying(game('upNext'), [deleted, other], NOW).newPlaythrough).not.toBeNull()
  })

  it('refuses a deleted game', () => {
    expect(() => planStartPlaying(game('upNext', { deletedAt: T0 }), [], NOW)).toThrow(/deleted/)
  })

  it('refuses a game that is already playing, finished or dropped', () => {
    // Finished: queue it (up next) to replay. Dropped: resuming asks continue
    // or start over, which is P4a.1.
    for (const stage of ['playing', 'finished', 'dropped'] as const) {
      expect(() => planStartPlaying(game(stage), [], NOW)).toThrow(new RegExp(stage))
    }
  })
})
