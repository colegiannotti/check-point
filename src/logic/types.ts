// Record types: the shape of every record Checkpoint stores.
// Mirrors the SPEC.md "Data model" section field for field.
//
// These are compile-time descriptions only. TypeScript erases interfaces and
// type aliases at build time, so this file adds no code to the app; it lets
// the compiler reject a record with a missing, misspelled or wrong-typed field.
//
// Rules (see SPEC.md and CLAUDE.md):
// - Store facts only. Nothing here may be derivable from other records
//   (no total playtime, score, session duration, current game, badges).
// - "Not set" is `null` (like C#'s `int?`), so the compiler makes every caller
//   handle the empty case. Free text is a plain string, '' when blank.
// - Clock readings and rubric scores are their own records, not Game fields.

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

/** A record ID: a UUID string from crypto.randomUUID(). Never a counter. */
export type Id = string

/**
 * A moment in time, stored as an ISO 8601 UTC string,
 * e.g. "2026-12-15T16:32:09.000Z" (what Date.prototype.toISOString() gives).
 * Readable in the export file, survives JSON unchanged, sorts correctly as text.
 */
export type Timestamp = string

/**
 * A calendar date with no time of day, "YYYY-MM-DD", e.g. "2026-03-20".
 * Used for release dates: storing those as UTC instants could shift them a day.
 */
export type CalendarDate = string

/** Fields every record has, so records can sync between devices later. */
export interface BaseRecord {
  id: Id
  createdAt: Timestamp
  updatedAt: Timestamp
  /** Set instead of erasing the record (soft delete). null = not deleted. */
  deletedAt: Timestamp | null
}

// ---------------------------------------------------------------------------
// Allowed values
//
// TypeScript's `enum` keyword is off (tsconfig `erasableSyntaxOnly`), so each
// set of allowed values is an array marked `as const` plus a type made from it.
// The type gives compile-time checks; the array lets import validation (P1.10)
// check values at runtime. Values are stored as readable text, not numbers.
// ---------------------------------------------------------------------------

/** Game lifecycle, in order: watchlist → backlog → up next → playing → finished / dropped. */
export const LIFECYCLE_STAGES = [
  'watchlist',
  'backlog',
  'upNext',
  'playing',
  'finished',
  'dropped',
] as const
export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number]

/** 'platinum' means platinum or 100%, whichever the platform has. */
export const COMPLETION_GOALS = ['platinum', 'none'] as const
export type CompletionGoal = (typeof COMPLETION_GOALS)[number]

/** Gut-feel tier, best to worst. Assigned by feel, never computed from the score. */
export const TIERS = ['S', 'A', 'B', 'C', 'D', 'F'] as const
export type Tier = (typeof TIERS)[number]

/** Where a clock reading was entered. */
export const CLOCK_READING_SOURCES = ['sessionStart', 'sessionEnd', 'manual'] as const
export type ClockReadingSource = (typeof CLOCK_READING_SOURCES)[number]

/** Optional log entry type: thought, plan note, next-session note. */
export const LOG_ENTRY_TYPES = ['thought', 'planNote', 'nextSessionNote'] as const
export type LogEntryType = (typeof LOG_ENTRY_TYPES)[number]

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

export interface Game extends BaseRecord {
  title: string
  /** The platform I play it on, e.g. "PS5". null = not set. */
  platform: string | null
  /** Cover image URL. null = none yet (placeholder shown). */
  coverArtUrl: string | null
  stage: LifecycleStage
  /**
   * Place in the up-next queue: lower comes first. null when the game is not
   * in up next. A plain number so a game can later be placed between two others
   * (e.g. 2.5) without renumbering; the order is a fact I enter, so it's stored.
   */
  upNextPosition: number | null
  releaseDate: CalendarDate | null
  /** Watchlist "buy/play on day one" flag. */
  dayOne: boolean
  completionGoal: CompletionGoal
  /** Trophy/achievement progress, 0–100. null = not entered. */
  trophyProgressPercent: number | null
  missableNotes: string
  reviewText: string
  tier: Tier | null
}

/** A real-world play session. Duration is computed, never stored. */
export interface Session extends BaseRecord {
  gameId: Id
  startedAt: Timestamp
  /** null while the session is open. */
  endedAt: Timestamp | null
  /** True when the app closed it at start + max + 10 min (see SPEC). */
  autoClosed: boolean
}

/** The in-game playtime clock as read at some moment. */
export interface ClockReading extends BaseRecord {
  gameId: Id
  /** null = taken outside any session (e.g. added from Game Detail). */
  sessionId: Id | null
  /** In-game clock in whole minutes, e.g. 32:10 → 1930. */
  inGameMinutes: number
  takenAt: Timestamp
  source: ClockReadingSource
}

/** A typed or dictated journal note. */
export interface LogEntry extends BaseRecord {
  gameId: Id
  /** null = written with no open session. */
  sessionId: Id | null
  /** When the note was written. Separate from createdAt so it can be corrected. */
  loggedAt: Timestamp
  text: string
  type: LogEntryType | null
}

export interface RubricCategory extends BaseRecord {
  name: string
  displayOrder: number
}

export interface RubricSubcategory extends BaseRecord {
  categoryId: Id
  name: string
  /** Fixed max points, set in the rubric (not per game). */
  maxPoints: number
  displayOrder: number
}

/**
 * Points a game earned in one subcategory. Its existence means the
 * subcategory is "opted in" for that game. At most one per game + subcategory.
 */
export interface RubricScore extends BaseRecord {
  gameId: Id
  subcategoryId: Id
  points: number
  /** Copy of the subcategory's maxPoints when scored, so rubric edits don't rewrite old scores. */
  maxPointsAtScoring: number
}

/** The single app-settings record. */
export interface Settings extends BaseRecord {
  /** Session max before "Are you still playing?", in minutes. Default 240. */
  sessionMaxMinutes: number
  /** Provisional current-game pin. null = nothing pinned. */
  pinnedGameId: Id | null
}
