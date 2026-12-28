// The stop screen's rules (P2.16). See SPEC.md "Sessions and playtime".
//
// - End saves the session first; everything here is an optional extra on it:
//   the next-session note, and the in-game clock.
// - Only a clock time I typed or confirmed is saved. The estimate is shown as
//   "It says 9:07", and counts only when that is tapped.
// - A clock that gained clearly less than the timer offers its own length for
//   the session. It never changes it by itself: some clocks pause in menus.
//   One that gained more offers nothing: that's play I didn't record, which
//   playtime already counts as untracked.
// - A clock that gained more than the real time since the last clock time can't
//   be right, so it gets a warning (not a refusal: the earlier one may be the
//   wrong one).
// - Everything goes by what was known when the session ended, because the
//   screen can be reopened later from Home's "Unsaved note" line.

import { formatClock, parseClock, type ClockFields } from './clockPrompt'
import { canSaveEntry, type EntryScreenGame } from './entryForm'
import { playthroughPlaytime } from './playtime'
import { CLOCK_SLACK_MINUTES, clockAtStart, playedFromLength, sessionGame, type ReviewPrompt, type SessionPromptInput } from './sessionPrompt'
import { isPastAutoClose, openSessions } from './sessions'
import type { ClockReading, Id, Timestamp } from './types'

const MINUTE_MS = 60_000

export type StopScreenInput = SessionPromptInput

/** Start asks for the in-game clock only while the playthrough has no clock time. */
export function asksStartClock(playthroughId: Id, clockReadings: readonly ClockReading[]): boolean {
  return !clockReadings.some((r) => r.playthroughId === playthroughId && r.deletedAt === null)
}

export interface StopReady {
  kind: 'ready'
  sessionId: Id
  game: EntryScreenGame
  startedAt: Timestamp
  endedAt: Timestamp
  /** The session's length (decimal minutes). */
  sessionMinutes: number
  /** What the clock should say, in whole minutes. null = no earlier clock time to go by, or an untimed session since. */
  estimateMinutes: number | null
  lastReading: { minutes: number; takenAt: Timestamp } | null
  clockAtStart: ReviewPrompt['clockAtStart']
  /** False once the session would have closed by itself, or another one is running. */
  canUndo: boolean
}

/** What the stop screen shows for a session that has ended. */
export function stopScreen(input: StopScreenInput, sessionId: Id, now: Timestamp): StopReady | { kind: 'unavailable' } {
  const session = input.sessions.find((s) => s.id === sessionId && s.deletedAt === null)
  const game = session && sessionGame(session, input)
  if (!session || !game || session.endedAt === null) return { kind: 'unavailable' }

  const { startedAt, endedAt, playthroughId } = session
  const end = Date.parse(endedAt)
  const known = {
    ...input,
    sessions: input.sessions.filter((s) => Date.parse(s.startedAt) <= end),
    clockReadings: input.clockReadings.filter((r) => Date.parse(r.takenAt) <= end),
  }
  const { latestReadingMinutes, minutesSinceLatestReading, untimedCount } = playthroughPlaytime(playthroughId, known, endedAt)
  const takenAt = known.clockReadings
    .filter((r) => r.playthroughId === playthroughId && r.deletedAt === null)
    .reduce((latest, r) => (r.takenAt > latest ? r.takenAt : latest), '')
  return {
    kind: 'ready',
    sessionId,
    game,
    startedAt,
    endedAt,
    sessionMinutes: (end - Date.parse(startedAt)) / MINUTE_MS,
    estimateMinutes:
      latestReadingMinutes === null || untimedCount > 0 ? null : Math.round(latestReadingMinutes + minutesSinceLatestReading),
    lastReading: latestReadingMinutes === null ? null : { minutes: latestReadingMinutes, takenAt },
    clockAtStart: clockAtStart(session, input),
    canUndo:
      openSessions(input.sessions).length === 0 &&
      !isPastAutoClose({ ...session, endedAt: null }, now, input.sessionMaxMinutes),
  }
}

/** What's typed on the stop screen but not saved yet. One per session. */
export interface StopDraft {
  sessionId: Id
  text: string
  /** When the note's first visible character was typed. null = no note. */
  startedAt: Timestamp | null
  clock: ClockFields
  /** "Use 30m" was tapped: the session gets the clock's length. */
  useClockLength: boolean
}

const NO_CLOCK: ClockFields = { hours: '', minutes: '' }
const clockEmpty = (c: ClockFields) => c.hours.trim() === '' && c.minutes.trim() === ''

/** The draft after a change, or null when nothing is typed any more. */
export function nextStopDraft(
  previous: StopDraft | null,
  sessionId: Id,
  changes: Partial<Pick<StopDraft, 'text' | 'clock' | 'useClockLength'>>,
  now: Timestamp,
): StopDraft | null {
  const old = previous ?? { sessionId, text: '', startedAt: null, clock: NO_CLOCK, useClockLength: false }
  const next = { ...old, ...(changes.clock && { useClockLength: false }), ...changes }
  if (next.text === '' && clockEmpty(next.clock)) return null
  return { ...next, startedAt: canSaveEntry(next.text) ? (old.startedAt ?? now) : null }
}

export interface StopClock {
  /** False when the boxes hold something that isn't a clock time. */
  valid: boolean
  /** The clock time, or null when there is none. */
  minutes: number | null
  /** It gained more than the real time since the last clock time. */
  impossible: boolean
  /** The session length to offer instead of the timer's, or null. */
  shorter: { minutes: number; estimated: boolean } | null
}

/** What the clock boxes mean for this session. */
export function stopClock(stop: StopReady, fields: ClockFields): StopClock {
  const minutes = parseClock(fields)
  if (minutes === null) return { valid: clockEmpty(fields), minutes, impossible: false, shorter: null }

  const { lastReading: last, clockAtStart: start } = stop
  const possible = last === null ? Infinity : (Date.parse(stop.endedAt) - Date.parse(last.takenAt)) / MINUTE_MS
  const impossible = last !== null && minutes - last.minutes > possible + CLOCK_SLACK_MINUTES

  const gained = start === null ? 0 : minutes - start.minutes
  const less = gained > 0 && Math.floor(stop.sessionMinutes) - gained > CLOCK_SLACK_MINUTES
  return { valid: true, minutes, impossible, shorter: less && start ? { minutes: gained, estimated: start.estimated } : null }
}

/** What Done saves on top of the ended session. Nothing entered = {}. */
export interface StopChanges {
  note?: { text: string; startedAt: Timestamp }
  clockMinutes?: number
  /** Only when the clock's length was chosen. */
  endedAt?: Timestamp
}

export function stopChanges(stop: StopReady, draft: StopDraft | null): StopChanges {
  if (draft === null) return {}
  const { minutes, shorter } = stopClock(stop, draft.clock)
  const played = draft.useClockLength && shorter ? playedFromLength(stop, shorter.minutes, stop.endedAt) : null
  return {
    ...(canSaveEntry(draft.text) && { note: { text: draft.text, startedAt: draft.startedAt ?? stop.endedAt } }),
    ...(minutes !== null && { clockMinutes: minutes }),
    ...(played && { endedAt: played.endedAt }),
  }
}

export interface WaitingStop {
  sessionId: Id
  title: string
  /** 'clock' when only a clock time was typed. */
  kind: 'note' | 'clock'
  text: string
}

/** Home's lines for stop screens left without Done. A resumed session's comes back when it ends. */
export function waitingStops(
  drafts: readonly StopDraft[],
  input: Pick<StopScreenInput, 'games' | 'playthroughs' | 'sessions'>,
): WaitingStop[] {
  return drafts.flatMap((draft): WaitingStop[] => {
    const session = input.sessions.find((s) => s.id === draft.sessionId && s.deletedAt === null && s.endedAt !== null)
    const game = session && sessionGame(session, input)
    if (!game) return []
    const line = { sessionId: draft.sessionId, title: game.title }
    if (canSaveEntry(draft.text)) return [{ ...line, kind: 'note', text: draft.text.trim() }]
    if (clockEmpty(draft.clock)) return []
    const minutes = parseClock(draft.clock)
    const text = minutes === null ? `${draft.clock.hours}:${draft.clock.minutes}` : formatClock(minutes)
    return [{ ...line, kind: 'clock', text }]
  })
}

/** Reads the stored stop drafts. Anything damaged is left out. */
export function readStopDrafts(raw: string | null): StopDraft[] {
  let list: unknown
  try {
    list = JSON.parse(raw ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(list)) return []
  return list.flatMap((item: unknown): StopDraft[] => {
    const o = (item ?? {}) as Record<string, unknown>
    if (typeof o.sessionId !== 'string' || typeof o.text !== 'string') return []
    const time = typeof o.startedAt === 'string' && !Number.isNaN(Date.parse(o.startedAt)) ? o.startedAt : null
    const c = (o.clock ?? {}) as Record<string, unknown>
    const clock = typeof c.hours === 'string' && typeof c.minutes === 'string' ? { hours: c.hours, minutes: c.minutes } : NO_CLOCK
    return [{ sessionId: o.sessionId, text: o.text, startedAt: time, clock, useClockLength: o.useClockLength === true }]
  })
}
