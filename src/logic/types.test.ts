// Tests for the record types.
//
// Types have no runtime behavior, so most of the checking here happens when
// `npm run typecheck` compiles this file:
// - Each `satisfies` line proves a valid example of a record compiles.
// - Each `@ts-expect-error` line MUST fail to compile. If a type change makes
//   that line valid (say, a misspelled stage becomes accepted), TypeScript
//   reports the directive as unused and the typecheck goes red.
// The runtime tests check the allowed-value arrays and the fixed Settings ID.

import { describe, expect, it } from 'vitest'
import {
  CLOCK_READING_SOURCES,
  COMPLETION_GOALS,
  LIFECYCLE_STAGES,
  LOG_ENTRY_TYPES,
  LOGGING_STYLES,
  PLAYTHROUGH_OUTCOMES,
  SETTINGS_ID,
  TIERS,
  type ClockReading,
  type Game,
  type LogEntry,
  type Playthrough,
  type RubricCategory,
  type RubricScore,
  type RubricSubcategory,
  type Session,
  type Settings,
} from '.'

const base = {
  id: '5d1c2f4e-8a3b-4c6d-9e0f-1a2b3c4d5e6f',
  createdAt: '2026-12-15T16:00:00.000Z',
  updatedAt: '2026-12-15T16:00:00.000Z',
  deletedAt: null,
}
const gameId = '11111111-1111-4111-8111-111111111111'
const playthroughId = '22222222-2222-4222-8222-222222222222'

const game = {
  ...base,
  title: 'Final Fantasy VII',
  coverArtUrl: null,
  stage: 'playing',
  upNextPosition: null,
  releaseDate: '1997',
  dayOne: false,
  completionGoal: 'none',
  trophyProgressPercent: null,
  missableNotes: '',
  reviewText: '',
  tier: null,
  loggingStyle: null,
  endless: false,
} satisfies Game

const playthrough = {
  ...base,
  gameId,
  platform: 'PS5',
  label: '',
  startedAt: '2026-12-01T20:00:00.000Z',
  endedAt: null,
  outcome: null,
} satisfies Playthrough

const session = {
  ...base,
  playthroughId,
  startedAt: '2026-12-15T15:00:00.000Z',
  endedAt: null,
  endState: 'known',
  stillPlayingAt: null,
} satisfies Session

const clockReading = {
  ...base,
  playthroughId,
  sessionId: null, // a reading with no session is allowed
  inGameMinutes: 1930,
  takenAt: '2026-12-15T15:00:00.000Z',
  source: 'manual',
} satisfies ClockReading

const logEntry = {
  ...base,
  gameId,
  playthroughId: null, // a note on a game with no playthrough is allowed
  sessionId: null,
  loggedAt: '2026-12-15T15:30:00.000Z',
  text: 'Trailer looks great',
  type: null,
  doneAt: null,
} satisfies LogEntry

const category = { ...base, name: 'Combat', displayOrder: 1 } satisfies RubricCategory
const subcategory = {
  ...base,
  categoryId: category.id,
  name: 'Fun',
  maxPoints: 10,
  displayOrder: 1,
} satisfies RubricSubcategory
const score = {
  ...base,
  gameId,
  subcategoryId: subcategory.id,
  points: 8,
  maxPointsAtScoring: 10,
} satisfies RubricScore
const settings = {
  ...base,
  id: SETTINGS_ID,
  sessionMaxMinutes: 240,
  pinnedGameId: null,
  loggingStyle: 'startEnd',
} satisfies Settings

// ---- Things that must NOT compile --------------------------------------

// @ts-expect-error: misspelled stage
const badStage: Game = { ...game, stage: 'Playing' }

// @ts-expect-error: derived values are never stored (no totalPlaytime on Game)
const derivedField: Game = { ...game, totalPlaytime: 2400 }

// @ts-expect-error: platform moved to Playthrough
const platformOnGame: Game = { ...game, platform: 'PS5' }

// @ts-expect-error: sessions belong to a playthrough, not directly to a game
const sessionWithGame: Session = { ...base, gameId, startedAt: '', endedAt: null, endState: 'known', stillPlayingAt: null }

// @ts-expect-error: unknown clock source
const badSource: ClockReading = { ...clockReading, source: 'guess' }

// @ts-expect-error: deletedAt must be present (null when not deleted), not left out
const noDeletedAt: RubricCategory = { id: base.id, createdAt: '', updatedAt: '', name: 'x', displayOrder: 1 }

// @ts-expect-error: tiers are S, A, B, C, D, F only
const badTier: Game = { ...game, tier: 'E' }

describe('record types', () => {
  it('builds a valid example of every record type', () => {
    const all = [game, playthrough, session, clockReading, logEntry, category, subcategory, score, settings]
    expect(all.every((r) => r.deletedAt === null)).toBe(true)
    // Keep the must-not-compile examples "used" so the linter doesn't flag them.
    expect([badStage, derivedField, platformOnGame, sessionWithGame, badSource, noDeletedAt, badTier]).toHaveLength(7)
  })

  it('lists lifecycle stages in lifecycle order', () => {
    expect(LIFECYCLE_STAGES).toEqual(['watchlist', 'backlog', 'upNext', 'playing', 'onBreak', 'finished', 'dropped'])
  })

  it('lists tiers best to worst', () => {
    expect(TIERS).toEqual(['S', 'A', 'B', 'C', 'D', 'F'])
  })

  it('has no duplicate values in any allowed-value list', () => {
    for (const list of [LIFECYCLE_STAGES, COMPLETION_GOALS, TIERS, PLAYTHROUGH_OUTCOMES, CLOCK_READING_SOURCES, LOG_ENTRY_TYPES, LOGGING_STYLES]) {
      expect(new Set(list).size).toBe(list.length)
    }
  })

  it('uses a valid UUID (version 4 format) for the fixed Settings ID', () => {
    expect(SETTINGS_ID).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
})
