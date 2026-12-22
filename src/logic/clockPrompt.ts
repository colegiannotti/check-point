// The Start session screen's rules (P2.8): what the clock prompt shows, and
// turning its two number boxes into a clock reading. See SPEC.md "Sessions and
// playtime".
//
// - The prompt is for the current game's open playthrough, prefilled with
//   sessionStartEstimate (last reading + recorded session time since).
// - A forgotten session past its auto-close deadline is counted only up to its
//   auto-close end time, because that's where starting a session will end it.
//   Counting it until now would prefill days of not playing.
// - Hours and minutes are separate boxes: the iPhone number pad has no ':'.

import { currentGameId, type CurrentGameInput } from './currentGame'
import type { EntryScreenGame } from './entryForm'
import { playthroughPlaytime, sessionStartEstimate } from './playtime'
import { quickActions } from './quickActions'
import { planAutoClose } from './sessions'
import type { Id, Timestamp } from './types'

/** What's typed in the two boxes. */
export interface ClockFields {
  hours: string
  minutes: string
}

export function clockFields(totalMinutes: number): ClockFields {
  return {
    hours: String(Math.floor(totalMinutes / 60)),
    minutes: String(totalMinutes % 60).padStart(2, '0'),
  }
}

/** Clock reading for display, e.g. 1129 → "18:49". */
export function formatClock(totalMinutes: number): string {
  const { hours, minutes } = clockFields(totalMinutes)
  return `${hours}:${minutes}`
}

/**
 * The boxes as whole minutes, or null if they aren't a clock time: not plain
 * digits, minutes over 59, or both empty. One empty box counts as 0.
 */
export function parseClock({ hours, minutes }: ClockFields): number | null {
  const h = hours.trim()
  const m = minutes.trim()
  if (h === '' && m === '') return null
  if (!/^\d{0,5}$/.test(h) || !/^\d{0,2}$/.test(m) || Number(m) > 59) return null
  return Number(h) * 60 + Number(m)
}

/** The − / + buttons; never below 0:00. */
export function stepClock(totalMinutes: number, delta: number): number {
  return Math.max(0, totalMinutes + delta)
}

export interface StartSessionInput extends CurrentGameInput {
  sessionMaxMinutes: number
}

export interface StartSessionReady {
  kind: 'ready'
  game: EntryScreenGame
  playthroughId: Id
  /** The prefill, in whole minutes. */
  estimateMinutes: number
  /** The last clock reading, or null if there is none. */
  latestReadingMinutes: number | null
  /** Recorded session time the estimate adds to that reading (decimal minutes). */
  minutesSinceLatestReading: number
}

export type StartSessionPrompt =
  | StartSessionReady
  | { kind: 'unavailable'; reason: 'noGame' | 'noPlaythrough' | 'sessionOpen' }

/** What the Start session screen shows; it starts exactly what Home's button offers. */
export function startSessionPrompt(input: StartSessionInput, now: Timestamp): StartSessionPrompt {
  const gameId = currentGameId(input)
  const action = quickActions({ ...input, currentGameId: gameId }, now).session
  if (action.kind === 'end') return { kind: 'unavailable', reason: 'sessionOpen' }
  if (action.kind === 'unavailable') return action
  const game = input.games.find((g) => g.id === gameId)
  if (game === undefined) return { kind: 'unavailable', reason: 'noGame' }

  const autoClosed = new Map(planAutoClose(input.sessions, now, input.sessionMaxMinutes).map((c) => [c.id, c]))
  const played = { ...input, sessions: input.sessions.map((s) => ({ ...s, ...autoClosed.get(s.id) })) }
  const { latestReadingMinutes, minutesSinceLatestReading } = playthroughPlaytime(action.playthroughId, played, now)
  return {
    kind: 'ready',
    game: { gameId: game.id, title: game.title, coverArtUrl: game.coverArtUrl },
    playthroughId: action.playthroughId,
    estimateMinutes: sessionStartEstimate(action.playthroughId, played, now),
    latestReadingMinutes,
    minutesSinceLatestReading,
  }
}
