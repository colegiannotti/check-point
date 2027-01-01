import { describe, expect, it } from 'vitest'
import {
  ENTRY_TYPE_OPTIONS,
  SAVE_TOAST_MS,
  canSaveEntry,
  entryScreenGame,
  savedToastMessage,
  toastRemainingMs,
  toggleEntryType,
} from './entryForm'
import type { CurrentGameInput } from './currentGame'
import { LOG_ENTRY_TYPES, type Game, type LifecycleStage, type Playthrough } from './types'

const T0 = '2026-12-01T00:00:00.000Z'

function game(id: string, stage: LifecycleStage = 'playing', extra: Partial<Game> = {}): Game {
  return {
    id,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    title: `Title ${id}`,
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

function playthrough(id: string, gameId: string, startedAt: string): Playthrough {
  return { id, createdAt: T0, updatedAt: T0, deletedAt: null, gameId, platform: null, label: '', startedAt, endedAt: null, endedOn: null, outcome: null }
}

function input(extra: Partial<CurrentGameInput> = {}): CurrentGameInput {
  return { games: [], playthroughs: [], sessions: [], entries: [], clockReadings: [], pinnedGameId: null, ...extra }
}

describe('ENTRY_TYPE_OPTIONS', () => {
  it('lists every entry type once, in the design order, with its label', () => {
    expect(ENTRY_TYPE_OPTIONS).toEqual([
      { type: 'thought', label: 'Thought' },
      { type: 'planNote', label: 'Plan note' },
      { type: 'nextSessionNote', label: 'Next-session note' },
    ])
    expect(ENTRY_TYPE_OPTIONS.map((o) => o.type).sort()).toEqual([...LOG_ENTRY_TYPES].sort())
  })
})

describe('toggleEntryType', () => {
  it('picks a type when none is picked', () => {
    expect(toggleEntryType(null, 'thought')).toBe('thought')
  })
  it('switches to another type', () => {
    expect(toggleEntryType('thought', 'planNote')).toBe('planNote')
  })
  it('tapping the picked type clears it (type is optional)', () => {
    expect(toggleEntryType('nextSessionNote', 'nextSessionNote')).toBeNull()
  })
})

describe('canSaveEntry', () => {
  it('refuses empty and whitespace-only text', () => {
    expect(canSaveEntry('')).toBe(false)
    expect(canSaveEntry('  \n\t ')).toBe(false)
  })
  it('allows any text with a visible character', () => {
    expect(canSaveEntry(' a ')).toBe(true)
  })
})

describe('savedToastMessage', () => {
  it('names the game', () => {
    expect(savedToastMessage('Final Fantasy VII')).toBe('Saved to Final Fantasy VII')
  })
})

describe('toastRemainingMs', () => {
  const shown = 1_000_000
  it('is the full duration right after showing', () => {
    expect(toastRemainingMs(shown, shown)).toBe(SAVE_TOAST_MS)
  })
  it('counts down', () => {
    expect(toastRemainingMs(shown, shown + 1_500)).toBe(SAVE_TOAST_MS - 1_500)
  })
  it('is 0 at and after the end, never negative', () => {
    expect(toastRemainingMs(shown, shown + SAVE_TOAST_MS)).toBe(0)
    expect(toastRemainingMs(shown, shown + SAVE_TOAST_MS + 60_000)).toBe(0)
  })
  it('takes a custom duration', () => {
    expect(toastRemainingMs(shown, shown + 100, 300)).toBe(200)
  })
  it('lasts a few seconds', () => {
    expect(SAVE_TOAST_MS).toBe(5_000)
  })
})

describe('entryScreenGame', () => {
  it('is null when there is no current game', () => {
    expect(entryScreenGame(input({ games: [game('g1', 'backlog')] }))).toBeNull()
  })

  it('is the current game: id, title and cover', () => {
    const g = game('g1', 'playing', { title: 'Final Fantasy VII', coverArtUrl: 'https://x/ff7.jpg' })
    expect(entryScreenGame(input({ games: [g] }))).toEqual({
      gameId: 'g1',
      title: 'Final Fantasy VII',
      coverArtUrl: 'https://x/ff7.jpg',
    })
  })

  it('follows the current-game rule (latest activity wins)', () => {
    const result = entryScreenGame(
      input({
        games: [game('g1'), game('g2')],
        playthroughs: [playthrough('p1', 'g1', '2026-12-01T01:00:00.000Z'), playthrough('p2', 'g2', '2026-12-01T02:00:00.000Z')],
      }),
    )
    expect(result?.gameId).toBe('g2')
  })

  it('follows the pin', () => {
    const result = entryScreenGame(input({ games: [game('g1'), game('g2', 'backlog')], pinnedGameId: 'g2' }))
    expect(result?.gameId).toBe('g2')
  })
})
