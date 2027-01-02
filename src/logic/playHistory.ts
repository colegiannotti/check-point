// A game's play history (P4a.6): its sessions and clock times as one list, and
// one session by itself. See SPEC.md "Game Detail".
//
// - Newest first. A session's clock times are part of its row; a clock time
//   without a session (or whose session was deleted) has its own.
// - A weekly check-in says what it came to, by the rule Home uses (weeklyPlay.ts).
// - A game played more than once is listed per run, because each save has a clock
//   of its own. The run that is going on comes first.

import { isTypedHours } from './clockEdit'
import { formatClock } from './clockPrompt'
import { formatDay, formatDayTime, formatTime } from './dates'
import type { EntryScreenGame } from './entryForm'
import { formatPlaytime } from './homeDashboard'
import { byTakenAt, clockGain, gamePlaytime, sessionDurationMinutes, type PlaytimeInput } from './playtime'
import type { Route } from './routes'
import { addedAfterwards, runsByEnd } from './runs'
import type { ClockReading, Game, Id, LogEntry, Playthrough, Session, Timestamp } from './types'
import { checkInText } from './weeklyPlay'

/** How many rows the game's page shows. */
const RECENT_ROWS = 3

export type HistoryInput = PlaytimeInput & { games: readonly Game[] }

export interface HistoryRow {
  id: Id
  /** What it opens. */
  route: Route
  /** When and what, e.g. "Sun, Jan 10 · Weekly check-in". */
  label: string
  /** What it came to, e.g. "42m", "2h 10m in a week". */
  text: string
  /** What the clock said, e.g. "9:35", or "8:53 → 9:35" for a session. */
  clock: string | null
}

export interface HistoryGroup {
  runId: Id
  /** Which run this is; null when there's only one. */
  heading: string | null
  rows: HistoryRow[]
}

export interface PlayHistory {
  title: string
  /** Runs with nothing in them are left out. */
  groups: HistoryGroup[]
  /** The newest few, for the game's page. */
  recent: HistoryRow[]
  count: number
  /** The run a clock time can be added to. null = never started, or played before the app (Edit game has its hours). */
  addTo: Id | null
}

export function playHistory(gameId: Id, input: HistoryInput, now: Timestamp, timeZone?: string): PlayHistory | null {
  const game = input.games.find((g) => g.id === gameId && g.deletedAt === null)
  if (game === undefined) return null
  const runs = runsByEnd(gameId, input.playthroughs)
  const groups = runs
    .map((run, i): HistoryGroup => ({
      runId: run.id,
      heading: runs.length === 1 ? null : [`Run ${i + 1}`, run.label, run.platform].filter(Boolean).join(' · '),
      rows: runRows(run, input, now, timeZone),
    }))
    .reverse()
    .filter((group) => group.rows.length > 0)
  const rows = groups.flatMap((group) => group.rows)
  const latest = runs.at(-1)
  return {
    title: game.title,
    groups,
    recent: rows.slice(0, RECENT_ROWS),
    count: rows.length,
    addTo: latest === undefined || addedAfterwards(latest) ? null : latest.id,
  }
}

function runRows(run: Playthrough, input: HistoryInput, now: Timestamp, timeZone?: string): HistoryRow[] {
  const isLive = (r: Session | ClockReading) => r.playthroughId === run.id && r.deletedAt === null
  const sessions = input.sessions.filter(isLive)
  const readings = input.clockReadings.filter(isLive).sort(byTakenAt)
  const ids = new Set(sessions.map((s) => s.id))

  const sessionRows = sessions.map((s): TimedRow => ({
    time: s.startedAt,
    id: s.id,
    route: { screen: 'session', sessionId: s.id },
    label: `${formatDayTime(s.startedAt, now, timeZone)} · Session`,
    text: lengthText(s, now),
    clock: clockSpan(readings.filter((r) => r.sessionId === s.id)),
  }))
  const clockRows = readings
    .filter((r) => r.sessionId === null || !ids.has(r.sessionId))
    .map((r): TimedRow => ({
      time: r.takenAt,
      id: r.id,
      route: { screen: 'editClock', readingId: r.id },
      ...clockRow(r, readings, run, now, timeZone),
    }))
  return [...sessionRows, ...clockRows].sort((a, b) => (a.time !== b.time ? (a.time > b.time ? -1 : 1) : a.id < b.id ? -1 : 1))
}

type TimedRow = HistoryRow & { time: Timestamp }

function clockRow(r: ClockReading, readings: readonly ClockReading[], run: Playthrough, now: Timestamp, timeZone?: string): Pick<HistoryRow, 'label' | 'text' | 'clock'> {
  // Dated when I typed them, which says nothing about when I played.
  if (isTypedHours(r, [run])) return { label: 'Hours you typed', text: formatPlaytime(r.inGameMinutes), clock: null }
  const clock = formatClock(r.inGameMinutes)
  const gain = clockGain(r, readings)
  if (r.source === 'weekly') {
    const what = gain === null && r.inGameMinutes === 0 ? 'New save' : 'Weekly check-in'
    return { label: `${formatDay(r.takenAt, now, timeZone)} · ${what}`, text: checkInText(r, readings, now, timeZone), clock }
  }
  return { label: `${formatDayTime(r.takenAt, now, timeZone)} · Clock time`, text: gainText(gain), clock }
}

function gainText(gain: number | null): string {
  if (gain === null) return 'First clock time'
  if (gain === 0) return 'No change'
  return gain < 0 ? 'Lower than the one before' : `+${formatPlaytime(gain)}`
}

function lengthText(session: Session, now: Timestamp): string {
  if (session.endedAt === null) return 'In progress'
  return session.endState === 'known' ? formatPlaytime(sessionDurationMinutes(session, now)) : 'Untimed'
}

/** `readings` oldest first. */
function clockSpan(readings: readonly ClockReading[]): string | null {
  if (readings.length === 0) return null
  const ends = readings.length === 1 ? readings : [readings[0], readings[readings.length - 1]]
  return ends.map((r) => formatClock(r.inGameMinutes)).join(' → ')
}

// ---------------------------------------------------------------------------
// One session
// ---------------------------------------------------------------------------

export interface SessionDetail {
  game: EntryScreenGame
  day: string
  /** "8:05 PM to 8:47 PM", or only the start when the end isn't known. */
  times: string
  length: string
  clockTimes: { readingId: Id; label: string; clock: string }[]
  /** What deleting it does. */
  deleting: string
}

export function sessionDetail(
  sessionId: Id,
  input: HistoryInput & { entries: readonly LogEntry[] },
  now: Timestamp,
  timeZone?: string,
): SessionDetail | null {
  const session = input.sessions.find((s) => s.id === sessionId && s.deletedAt === null)
  const run = session && input.playthroughs.find((p) => p.id === session.playthroughId && p.deletedAt === null)
  const game = run && input.games.find((g) => g.id === run.gameId && g.deletedAt === null)
  if (session === undefined || game === undefined) return null

  const readings = input.clockReadings.filter((r) => r.sessionId === sessionId && r.deletedAt === null).sort(byTakenAt)
  const notes = input.entries.filter((e) => e.sessionId === sessionId && e.deletedAt === null)
  const start = formatTime(session.startedAt, timeZone)
  return {
    game: { gameId: game.id, title: game.title, coverArtUrl: game.coverArtUrl },
    day: formatDay(session.startedAt, now, timeZone),
    times: session.endedAt !== null && session.endState === 'known' ? `${start} to ${formatTime(session.endedAt, timeZone)}` : `Started ${start}`,
    length: lengthText(session, now),
    clockTimes: readings.map((r) => ({
      readingId: r.id,
      label: r.source === 'sessionStart' ? 'At the start' : r.source === 'sessionEnd' ? 'At the end' : 'Clock time',
      clock: formatClock(r.inGameMinutes),
    })),
    deleting: [staysText(notes.length, readings.length), playtimeText(game.id, sessionId, input, now)].filter(Boolean).join(' '),
  }
}

function staysText(notes: number, clockTimes: number): string | null {
  const count = (n: number, what: string) => (n === 0 ? null : `${n} ${what}${n === 1 ? '' : 's'}`)
  const kept = [count(notes, 'note'), count(clockTimes, 'clock time')].filter((text) => text !== null)
  return kept.length === 0 ? null : `Its ${kept.join(' and ')} ${notes + clockTimes === 1 ? 'stays' : 'stay'}.`
}

function playtimeText(gameId: Id, sessionId: Id, input: HistoryInput, now: Timestamp): string {
  const total = (sessions: readonly Session[]) => formatPlaytime(gamePlaytime(gameId, { ...input, sessions }, now).totalMinutes)
  const before = total(input.sessions)
  const after = total(input.sessions.filter((s) => s.id !== sessionId))
  return before === after ? `Your playtime stays ${before}.` : `Your playtime goes from ${before} to ${after}.`
}
