// How dates and ages read on screen. timeZone defaults to the device's own;
// tests pass one so they give the same answer everywhere.

import type { CalendarDate, Timestamp } from './types'

const DAY_MS = 24 * 60 * 60_000

/** The day for display, e.g. "Sun, Dec 20"; the year only when it isn't the current one. */
export function formatDay(time: Timestamp, now: Timestamp, timeZone?: string): string {
  return formatDate(time, now, {}, timeZone)
}

/** Day and time for display, e.g. "Sun, Dec 20, 8:30 PM"; the year only when it isn't the current one. */
export function formatDayTime(time: Timestamp, now: Timestamp, timeZone?: string): string {
  return formatDate(time, now, { hour: 'numeric', minute: '2-digit' }, timeZone)
}

/** The time of day for display, e.g. "8:30 PM". */
export function formatTime(time: Timestamp, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(time)).replace(/\u202f/g, ' ')
}

function formatDate(time: Timestamp, now: Timestamp, clock: Intl.DateTimeFormatOptions, timeZone?: string): string {
  const date = new Date(time)
  const year = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone })
  const sameYear = year.format(date) === year.format(new Date(now))
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    ...clock,
    timeZone,
  })
    .format(date)
    // Some engines put a narrow no-break space before AM/PM.
    .replace(/\u202f/g, ' ')
}

/** A calendar date for display, as precisely as it's known: "2019", "Aug 2019" or "Aug 1, 2019". */
export function formatCalendarDate(date: CalendarDate): string {
  const [year, month, day] = date.split('-')
  if (month === undefined) return year
  return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', ...(day !== undefined && { day: 'numeric' }), timeZone: 'UTC' })
    .format(Date.UTC(Number(year), Number(month) - 1, Number(day ?? 1)))
}

/**
 * Calendar days from `time` to `now`: last night is 1 even if it's only 8 hours
 * ago. A time in the future (the phone's clock was changed) counts as today.
 */
export function daysAgo(time: Timestamp, now: Timestamp, timeZone?: string): number {
  return Math.max(0, localDayNumber(now, timeZone) - localDayNumber(time, timeZone))
}

/** The local calendar day, e.g. "2026-12-30". */
export function localDay(time: Timestamp, timeZone?: string): string {
  return new Date(localDayNumber(time, timeZone) * DAY_MS).toISOString().slice(0, 10)
}

/** The local calendar day as a count of days, so subtracting two is safe across clock changes. */
export function localDayNumber(time: Timestamp, timeZone?: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone })
    .formatToParts(new Date(time))
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return Date.UTC(part('year'), part('month') - 1, part('day')) / DAY_MS
}

/** The local day of the week: 0 = Sunday … 6 = Saturday. */
export function localWeekday(time: Timestamp, timeZone?: string): number {
  return (localDayNumber(time, timeZone) + 4) % 7 // Day 0, 1970-01-01, was a Thursday.
}

/** An age for display, rounded down: 0 → "today", 1 → "yesterday", 21 → "3 weeks ago". */
export function formatAgo(days: number): string {
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  if (days < 61) return count(days / 7, 'week')
  if (days < 365) return count(days / 30.44, 'month')
  return count(days / 365, 'year')
}

function count(amount: number, unit: string): string {
  const whole = Math.floor(amount)
  return `${whole} ${unit}${whole === 1 ? '' : 's'} ago`
}
