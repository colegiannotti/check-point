// The Library screen: which games it lists, in what order, and what the menu
// on a game offers (P4a.2). See SPEC.md "Library". The stage rules themselves
// are in stages.ts and the pin rule in currentGame.ts; this only asks them.

import { canPin } from './currentGame'
import { formatPlaytime } from './homeDashboard'
import { gamePlaytime, type PlaytimeInput } from './playtime'
import { asksToContinue, stageLabel, stageMoves, upNextQueue } from './stages'
import type { Game, Id, LifecycleStage, Playthrough, Timestamp } from './types'

/** Groups and filters go from what I'm playing to what I'm done with. */
const STAGE_ORDER: readonly LifecycleStage[] = [
  'playing',
  'onBreak',
  'upNext',
  'backlog',
  'watchlist',
  'finished',
  'dropped',
]

/** 'endless' = the endless games I could pick up again, so not the retired ones. */
export type LibraryFilter = 'all' | 'endless' | LifecycleStage

const FILTER_ORDER: readonly LibraryFilter[] = ['all', 'playing', 'onBreak', 'endless', ...STAGE_ORDER.slice(2)]

export type LibraryInput = PlaytimeInput & {
  games: readonly Game[]
  /** The pinnedGameId setting. */
  pinnedGameId: Id | null
}

export interface LibraryRow {
  id: Id
  title: string
  coverArtUrl: string | null
  /** Platform, release year and playtime, as far as they're known, e.g. "PS5 · 2024 · 2h 5m". '' = none. */
  details: string
  /** What the group's name doesn't say: an endless game, "Retired" once dropped. */
  tag: string | null
  pinned: boolean
}

export interface LibraryView {
  /** The stages that have games, plus the chosen one. Counts ignore the search. */
  filters: { filter: LibraryFilter; label: string; count: number }[]
  /** Never an empty group. */
  groups: {
    stage: LifecycleStage
    label: string
    rows: LibraryRow[]
    /** Up next with two or more games, and none of them hidden: then a place in the list is a place in the queue. */
    canReorder: boolean
  }[]
}

export function libraryView(
  input: LibraryInput,
  { filter, search }: { filter: LibraryFilter; search: string },
  now: Timestamp,
): LibraryView {
  const games = input.games.filter((g) => g.deletedAt === null)
  const shown = games.filter((g) => inFilter(g, filter) && titleMatches(g.title, search))

  const allQueuedShown = (filter === 'all' || filter === 'upNext') && plainTitle(search) === ''

  return {
    filters: FILTER_ORDER.map((f) => ({
      filter: f,
      label: filterLabel(f),
      count: games.filter((g) => inFilter(g, f)).length,
    })).filter((f) => f.count > 0 || f.filter === filter || f.filter === 'all'),
    groups: STAGE_ORDER.map((stage) => {
      const rows = inOrder(stage, shown.filter((g) => g.stage === stage)).map((g) => row(g, input, now))
      return { stage, label: filterLabel(stage), rows, canReorder: stage === 'upNext' && allQueuedShown && rows.length > 1 }
    }).filter((group) => group.rows.length > 0),
  }
}

function inFilter(game: Game, filter: LibraryFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'endless') return game.endless && game.stage !== 'dropped'
  return game.stage === filter
}

function filterLabel(filter: LibraryFilter): string {
  if (filter === 'all') return 'All'
  if (filter === 'endless') return 'Endless'
  return stageLabel({ stage: filter, endless: false })
}

function inOrder(stage: LifecycleStage, games: Game[]): Game[] {
  if (stage === 'upNext') return upNextQueue(games)
  return games.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base', numeric: true }))
}

function row(game: Game, input: LibraryInput, now: Timestamp): LibraryRow {
  const minutes = gamePlaytime(game.id, input, now).totalMinutes
  const details = [
    latestPlatform(game.id, input.playthroughs) ?? game.platform,
    game.releaseDate?.slice(0, 4),
    minutes > 0 ? formatPlaytime(minutes) : null,
  ]
  return {
    id: game.id,
    title: game.title,
    coverArtUrl: game.coverArtUrl,
    details: details.filter(Boolean).join(' · '),
    tag: game.endless ? (game.stage === 'dropped' ? stageLabel(game) : 'Endless') : null,
    pinned: game.id === input.pinnedGameId && canPin(game),
  }
}

/** The platform of the newest playthrough that has one. */
function latestPlatform(gameId: Id, playthroughs: readonly Playthrough[]): string | null {
  let latest: Playthrough | null = null
  for (const p of playthroughs) {
    if (p.gameId !== gameId || p.deletedAt !== null || p.platform === null) continue
    if (latest === null || p.startedAt > latest.startedAt) latest = p
  }
  return latest?.platform ?? null
}

/** Letters and digits only, without capitals or accents: the iPhone types ’ where a title may have '. */
export const plainTitle = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase()

/** Every word I typed is somewhere in the title. */
function titleMatches(title: string, search: string): boolean {
  const inTitle = plainTitle(title)
  return search.split(/\s+/).every((word) => inTitle.includes(plainTitle(word)))
}

// ---------------------------------------------------------------------------
// The menu on a game
// ---------------------------------------------------------------------------

export interface LibraryMenu {
  /** Where the game is now. */
  stage: string
  /** `asks`: playing it first needs an answer, continue the old save or start over. */
  moves: { to: LifecycleStage; label: string; asks: boolean }[]
  endless: boolean
  /** null = a game that has ended can't be pinned. */
  pin: 'pin' | 'unpin' | null
}

export function libraryMenu(game: Game, playthroughs: readonly Playthrough[], pinnedGameId: Id | null): LibraryMenu {
  return {
    stage: stageLabel(game),
    moves: stageMoves(game, playthroughs).map((to) => ({
      to,
      label: stageLabel({ stage: to, endless: game.endless }),
      asks: to === 'playing' && asksToContinue(game, playthroughs),
    })),
    endless: game.endless,
    pin: !canPin(game) ? null : game.id === pinnedGameId ? 'unpin' : 'pin',
  }
}
