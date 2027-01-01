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
 * A calendar date with no time of day, at year, month or day precision:
 * "YYYY", "YYYY-MM" or "YYYY-MM-DD", e.g. "2027", "2027-09", "2027-09-14".
 * Used for release dates, which often aren't announced to the day, and for when
 * I finished a game years ago. Storing them
 * as UTC instants could shift them a day; as text they sort correctly at any precision.
 */
export type CalendarDate = string

/**
 * The one Settings record always has this ID, on every device, so a future sync
 * sees one record (newest updatedAt wins) instead of one per device.
 * Still a valid UUID, so the "every ID is a UUID" rule holds.
 */
export const SETTINGS_ID: Id = '00000000-0000-4000-8000-000000000001'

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

/**
 * Game lifecycle: watchlist → backlog → up next → playing → finished / dropped.
 * 'onBreak' = I stopped, but may go on with the same save (added in schema v6).
 * Which moves are allowed: stages.ts.
 */
export const LIFECYCLE_STAGES = [
  'watchlist',
  'backlog',
  'upNext',
  'playing',
  'onBreak',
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

/** How a playthrough ended. null on the record while it's ongoing. */
export const PLAYTHROUGH_OUTCOMES = ['finished', 'dropped'] as const
export type PlaythroughOutcome = (typeof PLAYTHROUGH_OUTCOMES)[number]

/** Where a clock reading was entered. 'weekly' = on the weekly check-in (added in schema v8). */
export const CLOCK_READING_SOURCES = ['sessionStart', 'sessionEnd', 'manual', 'weekly'] as const
export type ClockReadingSource = (typeof CLOCK_READING_SOURCES)[number]

/** Optional log entry type: thought, plan note, next-session note. */
export const LOG_ENTRY_TYPES = ['thought', 'planNote', 'nextSessionNote'] as const
export type LogEntryType = (typeof LOG_ENTRY_TYPES)[number]

/**
 * How I log a game: with a timer ('startEnd'), with one Checkpoint button once
 * I've stopped ('onStop'), or with its clock time once a week ('weekly', added
 * in schema v8).
 */
export const LOGGING_STYLES = ['startEnd', 'onStop', 'weekly'] as const
export type LoggingStyle = (typeof LOGGING_STYLES)[number]

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

/**
 * A game title (e.g. FF7). Holds my plan for it now (stage, queue place) and my
 * current opinion (review, tier). Each run of it is a Playthrough.
 */
export interface Game extends BaseRecord {
  title: string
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
  /** null = same as the Settings choice. Added in schema v5 (P2.19). */
  loggingStyle: LoggingStyle | null
  /** A game with no ending (Balatro, Rocket League): it can't be finished. Added in schema v6 (P4a.1). */
  endless: boolean
  /**
   * Where I plan to play it, e.g. "PS5"; null = not set. The next new
   * playthrough starts with it; Playthrough.platform is what I really played
   * on. Added in schema v7 (P4a.4).
   */
  platform: string | null
}

/**
 * One run of a game, e.g. my 2027 PS5 save, or a New Game+ in 2030.
 * An in-game clock belongs to a save file, so sessions and clock readings
 * belong to a playthrough, not directly to the game. A replay or restart is a
 * new playthrough whose clock starts at 0 without breaking the old one's math.
 * Game.stage stays the plan for the game now; playthroughs are the history.
 */
export interface Playthrough extends BaseRecord {
  gameId: Id
  /** Platform for this run, e.g. "PS5". null = not set. */
  platform: string | null
  /** Optional name, '' when blank, e.g. "NG+", "Hard mode", "Second try". */
  label: string
  /** null = not known: a game I played before it was in the app. Could be null from schema v9 on (P4a.11). */
  startedAt: Timestamp | null
  /** The exact end, for a run I ended in the app. null = ongoing, or not known exactly. */
  endedAt: Timestamp | null
  /** The end as a rough date, when that's all I know. Never together with endedAt. Added in schema v9 (P4a.11). */
  endedOn: CalendarDate | null
  /** null = ongoing. This alone says whether the run is over (runs.ts). */
  outcome: PlaythroughOutcome | null
}

/**
 * What is known about a session's end time:
 * - known: I ended it, or answered the question about it.
 * - unchecked: the app's guess, or I answered No to "Are you still playing?". A pop-up asks.
 * - later: still a guess, but I tapped Later. A row on Home asks instead.
 * - untimed: I answered Not sure, so its length stays unknown.
 * Only a known end counts as playtime. One field, not several flags, so a
 * session can't be in two of these at once.
 */
export const SESSION_END_STATES = ['known', 'unchecked', 'later', 'untimed'] as const
export type SessionEndState = (typeof SESSION_END_STATES)[number]

/**
 * A real-world play session. Duration is computed, never stored.
 * No gameId: the game is one hop away through the playthrough, and a second
 * copy could disagree with it.
 */
export interface Session extends BaseRecord {
  playthroughId: Id
  startedAt: Timestamp
  /** null while the session is open. */
  endedAt: Timestamp | null
  /** Whether endedAt is really when I stopped. 'known' while the session is open. Schema v3 (P2.17). */
  endState: SessionEndState
  /**
   * When I last answered "Yes, still playing"; null = never. The next prompt
   * comes due one session max after this (or after startedAt). Added in schema v2.
   */
  stillPlayingAt: Timestamp | null
}

/** The in-game playtime clock (of one playthrough's save) as read at some moment. */
export interface ClockReading extends BaseRecord {
  playthroughId: Id
  /** null = taken outside any session (e.g. added from Game Detail). */
  sessionId: Id | null
  /** In-game clock in whole minutes, e.g. 32:10 → 1930. */
  inGameMinutes: number
  takenAt: Timestamp
  source: ClockReadingSource
}

/** A typed or dictated journal note. */
export interface LogEntry extends BaseRecord {
  /**
   * Kept even with a playthrough, because a note can exist with no playthrough.
   * When playthroughId is set, its game must be this gameId (the data layer checks).
   */
  gameId: Id
  /** null = no playthrough, e.g. a note on a watchlist game ("trailer looks great"). */
  playthroughId: Id | null
  /** null = written with no open session. */
  sessionId: Id | null
  /** When the note was written. Separate from createdAt so it can be corrected. */
  loggedAt: Timestamp
  text: string
  type: LogEntryType | null
  /**
   * When I marked a next-session note done; null = not done. Only takes it off
   * the top of Home: the note itself stays. Added in schema v4 (P2.18).
   */
  doneAt: Timestamp | null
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

/** The single app-settings record. Its id is always SETTINGS_ID. */
export interface Settings extends BaseRecord {
  /** Session max before "Are you still playing?", in minutes. Default 240. */
  sessionMaxMinutes: number
  /** Provisional current-game pin. null = nothing pinned. */
  pinnedGameId: Id | null
  /** For every game without a choice of its own. Added in schema v5 (P2.19). */
  loggingStyle: LoggingStyle
  /** The day the weekly check-in comes up: 0 = Sunday … 6 = Saturday. Added in schema v8 (P2.22). */
  weeklyDay: number
  /** When I last did or skipped the weekly check-in; null = never. Added in schema v8 (P2.22). */
  weeklyCheckedAt: Timestamp | null
}
