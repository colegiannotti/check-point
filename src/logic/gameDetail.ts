// The Game Detail page (P4a.5): one game's facts, its playtime, and what I can
// change about it. See SPEC.md "Game Detail".
//
// It only asks the rules that exist: stage moves (stages.ts), the pin
// (currentGame.ts), playtime (playtime.ts), how a run ended (runs.ts). What
// isn't known is null or empty, and the page leaves it out.

import { canPin } from './currentGame'
import { formatAgo, formatCalendarDate } from './dates'
import { lastPlayedDaysAgo } from './lastPlayed'
import { shownPlatform, type LibraryInput } from './library'
import { gamePlaytime } from './playtime'
import { isOver, latestRun, runEndDate } from './runs'
import { loggingStyleOf } from './settings'
import { asksToContinue, stageLabel, stageMoves } from './stages'
import type { Id, LifecycleStage, LoggingStyle, Tier, Timestamp } from './types'

export type GameDetailInput = LibraryInput & {
  /** The Settings choice, for a game without its own. */
  loggingStyle: LoggingStyle
}

export interface GameDetail {
  gameId: Id
  title: string
  coverArtUrl: string | null
  /** Platform and release date, as far as they're known, e.g. "PS5 · Sep 4, 2025". '' = neither. */
  facts: string
  /** Where the game is now. */
  stage: string
  /** `asks`: playing it first needs an answer, continue the old save or start over. */
  moves: { to: LifecycleStage; label: string; asks: boolean }[]
  endless: boolean
  /** null = a game that has ended can't be pinned. */
  pinned: boolean | null
  /** How it's logged: `choice` null = same as `setting`. null = it has ended, so there is nothing to log. */
  logging: { choice: LoggingStyle | null; setting: LoggingStyle } | null
  /** Finished or dropped. */
  hasEnded: boolean
  /** When a finished or dropped game ended, e.g. "Aug 2019"; null = not known, or it hasn't. */
  endedOn: string | null
  tier: Tier | null
  review: string

  /** Total playtime in minutes (decimal; format with formatPlaytime). */
  totalMinutes: number
  /** Sessions of unknown length that totalMinutes is missing. */
  untimedCount: number
  sessionCount: number
  /**
   * Play that no session covers. null = none, or the game isn't logged with a
   * timer: then nearly all of its play would count as that.
   */
  untrackedMinutes: number | null
  /** e.g. "yesterday"; null = never, playing right now, or the game has ended. */
  lastPlayed: string | null
}

/** The page for one game, or null when there is no such game (any more). */
export function gameDetail(gameId: Id, input: GameDetailInput, now: Timestamp, timeZone?: string): GameDetail | null {
  const game = input.games.find((g) => g.id === gameId && g.deletedAt === null)
  if (game === undefined) return null

  const hasEnded = game.stage === 'finished' || game.stage === 'dropped'
  const run = latestRun(gameId, input.playthroughs)
  const endDate = hasEnded && run !== null && isOver(run) ? runEndDate(run, timeZone) : null
  const playtime = gamePlaytime(gameId, input, now)
  const timed = loggingStyleOf(game, input.loggingStyle) === 'startEnd'
  const lastPlayed = hasEnded ? null : lastPlayedDaysAgo(gameId, input, now, timeZone)
  const platform = shownPlatform(game, input.playthroughs)

  return {
    gameId,
    title: game.title,
    coverArtUrl: game.coverArtUrl,
    facts: [platform, game.releaseDate && formatCalendarDate(game.releaseDate)].filter(Boolean).join(' · '),
    stage: stageLabel(game),
    moves: stageMoves(game, input.playthroughs).map((to) => ({
      to,
      label: stageLabel({ stage: to, endless: game.endless }),
      asks: to === 'playing' && asksToContinue(game, input.playthroughs),
    })),
    endless: game.endless,
    pinned: canPin(game) ? gameId === input.pinnedGameId : null,
    logging: hasEnded ? null : { choice: game.loggingStyle, setting: input.loggingStyle },
    hasEnded,
    endedOn: endDate && formatCalendarDate(endDate),
    tier: game.tier,
    review: game.reviewText.trim(),
    totalMinutes: playtime.totalMinutes,
    untimedCount: playtime.untimedCount,
    sessionCount: playtime.sessionCount,
    untrackedMinutes: timed && Math.round(playtime.untrackedMinutes) > 0 ? playtime.untrackedMinutes : null,
    lastPlayed: lastPlayed === null ? null : formatAgo(lastPlayed),
  }
}
