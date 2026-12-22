// The Start session (P2.8) and End session (P2.9) screens' rules: what the
// clock prompt shows, and turning its two number boxes into a clock reading.
// See SPEC.md "Sessions and playtime".
//
// - The start prompt is for the current game's open playthrough, prefilled with
//   sessionStartEstimate (last reading + recorded session time since).
// - A forgotten session past its auto-close deadline is counted only up to its
//   auto-close end time, because that's where starting a session will end it.
//   Counting it until now would prefill days of not playing.
// - The end prompt is for the open session, whichever game it's on. Its end time
//   is when the prompt opened, not when it's confirmed: that's when I stopped
//   playing, and the estimate counts up to the same moment.
// - Hours and minutes are separate boxes: the iPhone number pad has no ':'.

import { currentGameId, type CurrentGameInput } from './currentGame'
import type { EntryScreenGame } from './entryForm'
import { playthroughPlaytime, sessionDurationMinutes, sessionStartEstimate } from './playtime'
import { quickActions } from './quickActions'
import { planAutoClose } from './sessions'
import type { Game, Id, Timestamp } from './types'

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

/** What the clock card shows, on both screens. */
export interface ClockEstimate {
  /** The prefill, in whole minutes. */
  estimateMinutes: number
  /** The last clock reading, or null if there is none. */
  latestReadingMinutes: number | null
  /** Recorded session time the estimate adds to that reading (decimal minutes). */
  minutesSinceLatestReading: number
}

export interface StartSessionReady extends ClockEstimate {
  kind: 'ready'
  game: EntryScreenGame
  playthroughId: Id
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
  return {
    kind: 'ready',
    game: promptGame(game),
    playthroughId: action.playthroughId,
    ...clockEstimate(action.playthroughId, played, now),
  }
}

export interface EndSessionReady extends ClockEstimate {
  kind: 'ready'
  /** The session's own game, which may not be the current one (a pin). */
  game: EntryScreenGame
  sessionId: Id
  /** The end time to save: when the prompt opened. */
  endsAt: Timestamp
  /** The session's length at that end time (decimal minutes). */
  sessionMinutes: number
}

export type EndSessionPrompt = EndSessionReady | { kind: 'unavailable'; reason: 'noSession' }

/** What the End session screen shows; it ends exactly what Home's button offers. */
export function endSessionPrompt(input: StartSessionInput, now: Timestamp): EndSessionPrompt {
  const action = quickActions({ ...input, currentGameId: currentGameId(input) }, now).session
  const session = action.kind === 'end' ? input.sessions.find((s) => s.id === action.sessionId) : undefined
  const playthrough = input.playthroughs.find((p) => p.id === session?.playthroughId)
  const game = input.games.find((g) => g.id === playthrough?.gameId)
  if (session === undefined || game === undefined) return { kind: 'unavailable', reason: 'noSession' }
  return {
    kind: 'ready',
    game: promptGame(game),
    sessionId: session.id,
    endsAt: now,
    sessionMinutes: sessionDurationMinutes(session, now),
    ...clockEstimate(session.playthroughId, input, now),
  }
}

const promptGame = (game: Game): EntryScreenGame => ({ gameId: game.id, title: game.title, coverArtUrl: game.coverArtUrl })

function clockEstimate(playthroughId: Id, input: StartSessionInput, now: Timestamp): ClockEstimate {
  const { latestReadingMinutes, minutesSinceLatestReading } = playthroughPlaytime(playthroughId, input, now)
  return { estimateMinutes: sessionStartEstimate(playthroughId, input, now), latestReadingMinutes, minutesSinceLatestReading }
}
