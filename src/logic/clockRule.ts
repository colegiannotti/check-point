// The rule for in-game clock times: which ones look wrong, and why (P2.20).
// See SPEC.md "Clock times are checked".
//
// This file owns the rule. The data layer enforces it on every save
// (src/data/clockReadings.ts), and the screens show its text and pass on
// "Save anyway". Neither decides anything about it itself.
//
// - A clock normally only goes up, and never faster than real time. So a time
//   lower than the last one, or one that gained more than the time that has
//   passed, is doubted.
// - Doubted is not refused: an older save really does lower the clock, and the
//   earlier time may be the typo. It takes a confirmation.
// - A run's first clock time has nothing to be compared with.

import { formatClock } from './clockPrompt'
import { formatPlaytime } from './homeDashboard'
import { byTakenAt, gamePlaytime, type PlaytimeInput } from './playtime'
import type { ClockReading, Id, Timestamp } from './types'

const MINUTE_MS = 60_000
/** How far the clock may run ahead of real time: rounding, and a start clock typed a bit late. */
export const CLOCK_SLACK_MINUTES = 5

/** Clock times are whole minutes, 0 or more. */
export function isClockMinutes(value: number): boolean {
  return Number.isInteger(value) && value >= 0
}

export interface LastClockTime {
  minutes: number
  takenAt: Timestamp
}

/** The run's latest clock time up to `readAt`, or null. */
export function lastClockTime(readings: readonly ClockReading[], playthroughId: Id, readAt: Timestamp): LastClockTime | null {
  const last = readings
    .filter((r) => r.playthroughId === playthroughId && r.deletedAt === null && r.takenAt <= readAt)
    .sort(byTakenAt)
    .at(-1)
  return last === undefined ? null : { minutes: last.inGameMinutes, takenAt: last.takenAt }
}

/** 'lower' than the last clock time, or gained 'tooFast' for the real time since. */
export type ClockDoubt = 'lower' | 'tooFast'

/** Why a clock time looks wrong, or null if it doesn't. `readAt` = when I read it off the game. */
export function clockDoubt(
  { last, readAt }: { last: LastClockTime | null; readAt: Timestamp },
  minutes: number,
): ClockDoubt | null {
  if (last === null) return null
  const gained = minutes - last.minutes
  if (gained < 0) return 'lower'
  return gained > realMinutes(last.takenAt, readAt) + CLOCK_SLACK_MINUTES ? 'tooFast' : null
}

/** What a screen needs to check a clock time while it's being typed. */
export interface ClockCheck {
  last: LastClockTime | null
  readAt: Timestamp
  /**
   * The game's playtime now, and what it would be with 0:00 saved (so with
   * 0:30, that + 30). null = a later clock time decides the total.
   */
  playtime: { nowMinutes: number; atZeroMinutes: number } | null
}

/** `takenAt`: the time the clock time is saved at, when that isn't when it was read. */
export function clockCheck(
  input: PlaytimeInput,
  playthroughId: Id,
  { readAt, takenAt = readAt }: { readAt: Timestamp; takenAt?: Timestamp },
  now: Timestamp,
): ClockCheck {
  const { clockReadings, playthroughs } = input
  const gameId = playthroughs.find((p) => p.id === playthroughId)?.gameId
  const decidedLater = clockReadings.some(
    (r) => r.playthroughId === playthroughId && r.deletedAt === null && r.takenAt > takenAt,
  )
  const zero: ClockReading = {
    id: '', createdAt: now, updatedAt: now, deletedAt: null,
    playthroughId, sessionId: null, inGameMinutes: 0, takenAt, source: 'manual',
  }
  return {
    last: lastClockTime(clockReadings, playthroughId, readAt),
    readAt,
    playtime:
      gameId === undefined || decidedLater
        ? null
        : {
            nowMinutes: gamePlaytime(gameId, input, now).totalMinutes,
            atZeroMinutes: gamePlaytime(gameId, { ...input, clockReadings: [...clockReadings, zero] }, now).totalMinutes,
          },
  }
}

/** The warning for a clock time that looks wrong, or null if it doesn't. */
export function clockDoubtText(check: ClockCheck, minutes: number): string | null {
  const { last, readAt, playtime } = check
  const doubt = clockDoubt(check, minutes)
  if (doubt === null || last === null) return null
  const effect =
    playtime === null
      ? []
      : [`Saving this changes your playtime from ${formatPlaytime(playtime.nowMinutes)} to ${formatPlaytime(playtime.atZeroMinutes + minutes)}.`]
  const was = formatClock(last.minutes)
  return doubt === 'lower'
    ? [`Your last clock time was ${was}.`, ...effect, 'Right if you loaded an older save.'].join(' ')
    : [
        `That’s ${formatPlaytime(minutes - last.minutes)} more than your last clock time (${was}), but only ${formatPlaytime(realMinutes(last.takenAt, readAt))} have passed.`,
        ...effect,
        'Is it a typo?',
      ].join(' ')
}

function realMinutes(from: Timestamp, to: Timestamp): number {
  return (Date.parse(to) - Date.parse(from)) / MINUTE_MS
}
