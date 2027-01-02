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
// - One from before others (added later, or corrected) is compared with the one
//   after it the same way: that one mustn't be lower, or gain too much (P4a.6).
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

/** The run's first clock time after `readAt`, or null. */
export function nextClockTime(readings: readonly ClockReading[], playthroughId: Id, readAt: Timestamp): LastClockTime | null {
  const next = readings
    .filter((r) => r.playthroughId === playthroughId && r.deletedAt === null && r.takenAt > readAt)
    .sort(byTakenAt)[0]
  return next === undefined ? null : { minutes: next.inGameMinutes, takenAt: next.takenAt }
}

/**
 * 'lower' than the last clock time, or gained 'tooFast' for the real time since.
 * The same seen from the clock time after it: 'aboveNext', or 'nextTooFast'.
 */
export type ClockDoubt = 'lower' | 'tooFast' | 'aboveNext' | 'nextTooFast'

/** Why a clock time looks wrong, or null if it doesn't. `readAt` = when I read it off the game. */
export function clockDoubt(
  { last, next, readAt }: { last: LastClockTime | null; next: LastClockTime | null; readAt: Timestamp },
  minutes: number,
): ClockDoubt | null {
  const read = { minutes, takenAt: readAt }
  const before = last === null ? null : misfit(last, read)
  if (before !== null) return before
  const after = next === null ? null : misfit(read, next)
  return after === null ? null : after === 'lower' ? 'aboveNext' : 'nextTooFast'
}

function misfit(from: LastClockTime, to: LastClockTime): 'lower' | 'tooFast' | null {
  const gained = to.minutes - from.minutes
  if (gained < 0) return 'lower'
  return gained > realMinutes(from.takenAt, to.takenAt) + CLOCK_SLACK_MINUTES ? 'tooFast' : null
}

/** What a screen needs to check a clock time while it's being typed. */
export interface ClockCheck {
  last: LastClockTime | null
  /** Only for one from before other clock times. */
  next: LastClockTime | null
  readAt: Timestamp
  /**
   * The game's playtime now, and what it would be with 0:00 saved (so with
   * 0:30, that + 30). null = a later clock time decides the total.
   */
  playtime: { nowMinutes: number; atZeroMinutes: number } | null
}

/**
 * `takenAt`: the time the clock time is saved at, when that isn't when it was read.
 * `replaces`: the saved one being changed, which isn't compared with itself.
 */
export function clockCheck(
  input: PlaytimeInput,
  playthroughId: Id,
  { readAt, takenAt = readAt, replaces }: { readAt: Timestamp; takenAt?: Timestamp; replaces?: Id },
  now: Timestamp,
): ClockCheck {
  const { playthroughs } = input
  const others = input.clockReadings.filter((r) => r.id !== replaces)
  const gameId = playthroughs.find((p) => p.id === playthroughId)?.gameId
  const decidedLater = others.some(
    (r) => r.playthroughId === playthroughId && r.deletedAt === null && r.takenAt > takenAt,
  )
  const zero: ClockReading = {
    id: '', createdAt: now, updatedAt: now, deletedAt: null,
    playthroughId, sessionId: null, inGameMinutes: 0, takenAt, source: 'manual',
  }
  return {
    last: lastClockTime(others, playthroughId, readAt),
    next: nextClockTime(others, playthroughId, readAt),
    readAt,
    playtime:
      gameId === undefined || decidedLater
        ? null
        : {
            nowMinutes: gamePlaytime(gameId, input, now).totalMinutes,
            atZeroMinutes: gamePlaytime(gameId, { ...input, clockReadings: [...others, zero] }, now).totalMinutes,
          },
  }
}

/** The warning for a clock time that looks wrong, or null if it doesn't. */
export function clockDoubtText(check: ClockCheck, minutes: number): string | null {
  const { last, next, readAt, playtime } = check
  const doubt = clockDoubt(check, minutes)
  if (doubt === null) return null
  const effect =
    playtime === null
      ? []
      : [`Saving this changes your playtime from ${formatPlaytime(playtime.nowMinutes)} to ${formatPlaytime(playtime.atZeroMinutes + minutes)}.`]

  if (last !== null && (doubt === 'lower' || doubt === 'tooFast')) {
    const was = formatClock(last.minutes)
    const which = next === null ? 'your last clock time' : 'the clock time before it'
    return doubt === 'lower'
      ? [`${capital(which)} was ${was}.`, ...effect, 'Right if you loaded an older save.'].join(' ')
      : [
          `That’s ${formatPlaytime(minutes - last.minutes)} more than ${which} (${was}), but only ${formatPlaytime(realMinutes(last.takenAt, readAt))} ${next === null ? 'have passed' : 'passed in between'}.`,
          ...effect,
          'Is it a typo?',
        ].join(' ')
  }
  if (next === null) return null
  const then = formatClock(next.minutes)
  return doubt === 'aboveNext'
    ? `The clock time after it was ${then}, which is lower. Right if you loaded an older save in between.`
    : `The clock time after it was ${then}. That’s ${formatPlaytime(next.minutes - minutes)} more, but only ${formatPlaytime(realMinutes(readAt, next.takenAt))} passed in between. Is it a typo?`
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function realMinutes(from: Timestamp, to: Timestamp): number {
  return (Date.parse(to) - Date.parse(from)) / MINUTE_MS
}
