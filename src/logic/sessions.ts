// Session lifecycle: starting, ending, "Are you still playing?" and auto-close.
// See SPEC.md "Sessions and playtime".
//
// The rules, in plain terms:
// - One open session at a time. Starting a session ends any open one first.
// - Ending by hand (End Session, or starting another session) uses `now`.
// - The prompt comes due one session max after the session started, or after
//   my last "Yes, still playing" tap (stillPlayingAt). Yes pushes it out by
//   another max.
// - Nobody answers within 10 minutes of the prompt coming due → the session
//   auto-closes with end time = prompt due + 10 min (with no Yes, that's
//   start + max + 10 min) and endState 'unchecked'.
// - If the session is ended after that deadline (the app was closed, or I
//   start another session days later), it gets the auto-close end time
//   instead of `now`: it was due to close long ago, and `now` would add hours
//   I wasn't playing. planAutoClose runs the same rule when the app opens.
//
// Like a PLC watchdog timer: the session runs while it keeps being "kicked"
// (started, or confirmed with Yes); miss the kick window and it trips.
//
// Every function takes the current time and the session max as parameters
// (no Date.now(), no settings lookup), so tests are deterministic. They return
// the changes to make; src/data writes them.

import type { Session, SessionEndState, Timestamp } from './types'

/** Minutes the "Are you still playing?" prompt waits for an answer before auto-closing. */
export const AUTO_CLOSE_GRACE_MINUTES = 10

const MINUTE_MS = 60_000

function addMinutes(time: Timestamp, minutes: number): Timestamp {
  return new Date(Date.parse(time) + minutes * MINUTE_MS).toISOString()
}

const isOpen = (s: Session) => s.deletedAt === null && s.endedAt === null

/** Live sessions that haven't ended. Normally zero or one. */
export function openSessions(sessions: readonly Session[]): Session[] {
  return sessions.filter(isOpen)
}

/** When "Are you still playing?" comes due: (last Yes, else start) + max. */
export function nextPromptAt(session: Session, maxMinutes: number): Timestamp {
  return addMinutes(session.stillPlayingAt ?? session.startedAt, maxMinutes)
}

/** True when the session is open and its prompt is due (at exactly the max, too). */
export function isOverdue(session: Session, now: Timestamp, maxMinutes: number): boolean {
  return isOpen(session) && Date.parse(now) >= Date.parse(nextPromptAt(session, maxMinutes))
}

/** The end time an unanswered prompt gives the session: prompt due + 10 min. */
export function autoCloseEndTime(session: Session, maxMinutes: number): Timestamp {
  return addMinutes(nextPromptAt(session, maxMinutes), AUTO_CLOSE_GRACE_MINUTES)
}

/** True when the session is open and its auto-close deadline has passed (or is now). */
export function isPastAutoClose(session: Session, now: Timestamp, maxMinutes: number): boolean {
  return isOpen(session) && Date.parse(now) >= Date.parse(autoCloseEndTime(session, maxMinutes))
}

/** The fields to write when a session ends. */
export interface SessionEnd {
  endedAt: Timestamp
  endState: SessionEndState
}

/**
 * How an open session ends at `now`: at `now` by hand, or with the auto-close
 * end time if its deadline has already passed. Throws if the session isn't
 * open or `now` is before it started.
 */
export function endSession(session: Session, now: Timestamp, maxMinutes: number): SessionEnd {
  if (!isOpen(session)) throw new Error(`session ${session.id} isn't open`)
  if (isPastAutoClose(session, now, maxMinutes)) {
    return { endedAt: autoCloseEndTime(session, maxMinutes), endState: 'unchecked' }
  }
  if (Date.parse(now) < Date.parse(session.startedAt)) {
    throw new Error(`session ${session.id} starts at ${session.startedAt}, after ${now}`)
  }
  return { endedAt: now, endState: 'known' }
}

/** A session the app-open check closes, with the fields to write. */
export type AutoClose = SessionEnd & { id: Session['id'] }

/**
 * The app-open check (P1.7): every open session whose auto-close deadline has
 * passed by `now` closes with its auto-close end time and endState 'unchecked'.
 * Sessions still inside their window (even with the prompt due) are left alone;
 * the in-app prompt handles those. Returns [] when there's nothing to close.
 */
export function planAutoClose(
  sessions: readonly Session[],
  now: Timestamp,
  maxMinutes: number,
): AutoClose[] {
  return openSessions(sessions)
    .filter((s) => isPastAutoClose(s, now, maxMinutes))
    .map((s) => ({ id: s.id, endedAt: autoCloseEndTime(s, maxMinutes), endState: 'unchecked' }))
}

/** What starting a session at `now` does: end these open sessions, then create the new one. */
export interface SessionStartPlan {
  toEnd: (SessionEnd & { id: Session['id'] })[]
  newSession: Pick<Session, 'startedAt' | 'endedAt' | 'endState' | 'stillPlayingAt'>
}

/** Plan a session start at `now`: every open session ends first (one open session at a time). */
export function planSessionStart(
  sessions: readonly Session[],
  now: Timestamp,
  maxMinutes: number,
): SessionStartPlan {
  return {
    toEnd: openSessions(sessions).map((s) => ({ id: s.id, ...endSession(s, now, maxMinutes) })),
    newSession: { startedAt: now, endedAt: null, endState: 'known', stillPlayingAt: null },
  }
}

/**
 * The "Yes, still playing" answer: returns the new stillPlayingAt (= now), which
 * moves the next prompt to now + max. Throws if the session isn't open or its
 * auto-close deadline has passed (too late: it's closed as far as the rules go).
 */
export function confirmStillPlaying(session: Session, now: Timestamp, maxMinutes: number): Timestamp {
  if (!isOpen(session)) throw new Error(`session ${session.id} isn't open`)
  if (isPastAutoClose(session, now, maxMinutes)) {
    throw new Error(`session ${session.id} passed its auto-close time ${autoCloseEndTime(session, maxMinutes)}`)
  }
  return now
}
