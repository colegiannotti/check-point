// Adding a game by hand (P4a.4): what the form holds, and what it saves. See
// SPEC.md "Add Game". The data layer (repos.games.add) asks the title rules
// here on every save; the date rule is calendarDate.ts.

import { EMPTY_DATE, isDateFields, readDateFields, type DateFields } from './calendarDate'
import { plainTitle } from './library'
import { EMPTY_PAST, isPastFields, pastOutcome, readPastFields, type PastDetails, type PastFields } from './pastGame'
import { stageLabel } from './stages'
import type { CalendarDate, Game, Playthrough, PlaythroughOutcome, Timestamp } from './types'

/**
 * The stages a new game can start in, in the order to offer them. On break is
 * for a game I started here.
 */
export const ADD_STAGES = ['backlog', 'upNext', 'playing', 'watchlist'] as const
export type AddStage = (typeof ADD_STAGES)[number]

/** What the form offers: a stage, or that I played it before (pastGame.ts asks how it ended). */
export type AddChoice = AddStage | 'alreadyPlayed'

export interface NewGameInput {
  title: string
  platform: string | null
  releaseDate: CalendarDate | null
  endless: boolean
  /** Finished and dropped are for a game I already played. */
  stage: AddStage | PlaythroughOutcome
  /** What I know about that; only with finished and dropped. */
  past?: PastDetails
}

// ---------------------------------------------------------------------------
// The title
// ---------------------------------------------------------------------------

/** Why this can't be a game's title, or null if it can. */
export function gameTitleProblem(title: string): string | null {
  return title.trim() === '' ? 'The game needs a title.' : null
}

/**
 * What to ask when a game with this title is there already, or null. Only a
 * doubt: a remake can have the same name as the original.
 */
export function sameTitleText(games: readonly Game[], title: string): string | null {
  const key = titleKey(title)
  const same = games.find((g) => g.deletedAt === null && titleKey(g.title) === key)
  return same ? `“${same.title}” is already in your library, under ${stageLabel(same)}.` : null
}

/** Compared like the Library's search does, unless that leaves nothing (a title like "!!!"). */
const titleKey = (title: string) => plainTitle(title) || title.trim()

// ---------------------------------------------------------------------------
// The platform
// ---------------------------------------------------------------------------

/** The platforms I already use, most used first. Spellings that differ only in capitals are one. */
export function knownPlatforms(games: readonly Game[], playthroughs: readonly Playthrough[]): string[] {
  const spellings = new Map<string, Map<string, number>>()
  for (const { platform, deletedAt } of [...playthroughs, ...games]) {
    if (deletedAt !== null || platform === null || platform.trim() === '') continue
    const counts = spellings.get(platform.toLowerCase()) ?? new Map<string, number>()
    counts.set(platform, (counts.get(platform) ?? 0) + 1)
    spellings.set(platform.toLowerCase(), counts)
  }
  return [...spellings.values()]
    .map((counts) => ({
      name: [...counts].sort((a, b) => b[1] - a[1])[0][0],
      total: [...counts.values()].reduce((sum, n) => sum + n, 0),
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'en'))
    .map((p) => p.name)
}

// ---------------------------------------------------------------------------
// The form
// ---------------------------------------------------------------------------

/** The form as typed. Kept as a draft until it's saved, so looking something up doesn't lose it. */
export interface AddGameDraft {
  title: string
  platform: string
  stage: AddChoice
  date: DateFields
  endless: boolean
  /** Asked, and used, only for "Already played". */
  past: PastFields
}

export function emptyAddGame(stage: AddChoice): AddGameDraft {
  return { title: '', platform: '', stage, date: EMPTY_DATE, endless: false, past: EMPTY_PAST }
}

/** What Save sends to repos.games.add, or why it can't yet. */
export function addGameInput(
  draft: AddGameDraft,
  platforms: readonly string[],
  now: Timestamp,
  timeZone?: string,
): { input: NewGameInput } | { problem: string } {
  const titleProblem = gameTitleProblem(draft.title)
  if (titleProblem !== null) return { problem: titleProblem }
  const { title, stage, endless, past: fields } = draft
  const game = { title: title.trim(), platform: spelledAsKnown(draft.platform, platforms), endless }
  if (stage === 'alreadyPlayed') {
    const read = readPastFields(fields, { startedAt: null, now, timeZone })
    if ('problem' in read) return read
    return { input: { ...game, releaseDate: null, stage: pastOutcome(fields, endless), past: read.past } }
  }
  const read = readDateFields(draft.date)
  return 'problem' in read ? read : { input: { ...game, releaseDate: read.date, stage } }
}

/** A typed platform (null = empty), spelled as I already do. */
export function spelledAsKnown(typed: string, platforms: readonly string[]): string | null {
  const platform = typed.trim()
  return platforms.find((p) => p.toLowerCase() === platform.toLowerCase()) ?? (platform === '' ? null : platform)
}

/** The draft after a change, or null when the form is as it opened (`start`). */
export function nextAddGameDraft(
  current: AddGameDraft,
  change: Partial<AddGameDraft>,
  start: AddGameDraft,
): AddGameDraft | null {
  const next = { ...current, ...change }
  const typed = ({ title, platform, date, past }: AddGameDraft) =>
    [title, platform, date.year, date.month, date.day, past.ended.year, past.ended.month, past.ended.day, past.hours, past.review]
  const untouched =
    typed(next).every((text) => text === '') && !next.endless && next.past.tier === null && next.past.outcome === start.past.outcome
  return untouched && next.stage === start.stage ? null : next
}

/** Reads a stored draft. Anything damaged reads as no draft. */
export function readAddGameDraft(raw: string | null): AddGameDraft | null {
  let value: unknown
  try {
    value = JSON.parse(raw ?? 'null')
  } catch {
    return null
  }
  // A draft from before P4a.11 has no `past`.
  const d = typeof value === 'object' && value !== null ? ({ past: EMPTY_PAST, ...value } as AddGameDraft) : null
  const good =
    typeof d?.title === 'string' && typeof d.platform === 'string' && isDateFields(d.date) && typeof d.endless === 'boolean' &&
    [...ADD_STAGES, 'alreadyPlayed'].includes(d.stage) && isPastFields(d.past)
  return good ? d : null
}
