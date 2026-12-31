// Adding a game by hand (P4a.4): what the form holds, and what it saves. See
// SPEC.md "Add Game". The data layer (repos.games.add) asks the title rules
// here on every save; the date rule is calendarDate.ts.

import { EMPTY_DATE, readDateFields, type DateFields } from './calendarDate'
import { plainTitle } from './library'
import { stageLabel } from './stages'
import type { CalendarDate, Game, Playthrough } from './types'

/**
 * The stages a new game can start in, in the order to offer them. On break is
 * for a game I started here, and a game I already played is P4a.11.
 */
export const ADD_STAGES = ['backlog', 'upNext', 'playing', 'watchlist'] as const
export type AddStage = (typeof ADD_STAGES)[number]

export interface NewGameInput {
  title: string
  platform: string | null
  stage: AddStage
  releaseDate: CalendarDate | null
  endless: boolean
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
  stage: AddStage
  date: DateFields
  endless: boolean
}

export function emptyAddGame(stage: AddStage): AddGameDraft {
  return { title: '', platform: '', stage, date: EMPTY_DATE, endless: false }
}

/** What Save sends to repos.games.add, or why it can't yet. */
export function addGameInput(
  draft: AddGameDraft,
  platforms: readonly string[],
): { input: NewGameInput } | { problem: string } {
  const titleProblem = gameTitleProblem(draft.title)
  if (titleProblem !== null) return { problem: titleProblem }
  const read = readDateFields(draft.date)
  if ('problem' in read) return read
  const platform = draft.platform.trim()
  const known = platforms.find((p) => p.toLowerCase() === platform.toLowerCase())
  return {
    input: {
      title: draft.title.trim(),
      platform: known ?? (platform === '' ? null : platform),
      stage: draft.stage,
      releaseDate: read.date,
      endless: draft.endless,
    },
  }
}

/** The draft after a change, or null when the form is as it opened (`start` = the stage it opened on). */
export function nextAddGameDraft(
  current: AddGameDraft,
  change: Partial<AddGameDraft>,
  start: AddStage,
): AddGameDraft | null {
  const next = { ...current, ...change }
  const { year, month, day } = next.date
  const untouched = [next.title, next.platform, year, month, day].every((text) => text === '') && !next.endless
  return untouched && next.stage === start ? null : next
}

/** Reads a stored draft. Anything damaged reads as no draft. */
export function readAddGameDraft(raw: string | null): AddGameDraft | null {
  let value: unknown
  try {
    value = JSON.parse(raw ?? 'null')
  } catch {
    return null
  }
  const d = value as AddGameDraft | null
  const text = (...values: unknown[]) => values.every((v) => typeof v === 'string')
  if (!text(d?.title, d?.platform, d?.date?.year, d?.date?.month, d?.date?.day)) return null
  return ADD_STAGES.includes(d!.stage) && typeof d!.endless === 'boolean' ? d : null
}
