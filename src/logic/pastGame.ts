// A game I played before it was in the app (P4a.11): how it ended, and what
// little I still know about it. See SPEC.md "Past games". Used by Add Game
// ("Already played") and by editing such a game.
//
// - Only the outcome is needed. Everything else may stay empty, and then it is
//   stored as not known, never filled in with a guess.
// - Hours are stored as one clock time, so playtime follows its usual rule.

import { EMPTY_DATE, isDateFields, readDateFields, type DateFields } from './calendarDate'
import { endedOnProblem } from './runs'
import { PLAYTHROUGH_OUTCOMES, TIERS, type CalendarDate, type PlaythroughOutcome, type Tier, type Timestamp } from './types'

/** What is stored about a past game, next to its outcome. */
export interface PastDetails {
  endedOn: CalendarDate | null
  /** Hours played, in minutes. */
  minutes: number | null
  tier: Tier | null
  reviewText: string
}

/** That part of the form, as typed. */
export interface PastFields {
  outcome: PlaythroughOutcome
  ended: DateFields
  hours: string
  tier: Tier | null
  review: string
}

export const EMPTY_PAST: PastFields = { outcome: 'finished', ended: EMPTY_DATE, hours: '', tier: null, review: '' }

/** How a game can have ended. An endless one has no ending, unless `stored` says I finished it before I marked it. */
export function pastOutcomes(endless: boolean, stored?: PlaythroughOutcome): readonly PlaythroughOutcome[] {
  return endless && stored !== 'finished' ? ['dropped'] : PLAYTHROUGH_OUTCOMES
}

/** The outcome in the form, or the only one left when that one isn't possible. */
export function pastOutcome({ outcome }: PastFields, endless: boolean, stored?: PlaythroughOutcome): PlaythroughOutcome {
  const possible = pastOutcomes(endless, stored)
  return possible.includes(outcome) ? outcome : possible[0]
}

/** Hours as typed ("42", "42.5" or "42,5") in minutes; empty = null. */
export function parseHours(text: string): { minutes: number | null } | { problem: string } {
  const typed = text.trim().replace(',', '.')
  if (typed === '') return { minutes: null }
  const minutes = /^\d{1,5}(\.\d*)?$/.test(typed) ? Math.round(Number(typed) * 60) : 0
  return minutes > 0 ? { minutes } : { problem: 'Hours played needs a number like 42 or 42.5, or leave it empty.' }
}

/** Minutes as hours to edit. Two decimals are enough to get every minute back. */
export function hoursText(minutes: number | null): string {
  return minutes === null ? '' : String(Math.round((minutes / 60) * 100) / 100)
}

/** What the form comes to, or what's wrong with it. */
export function readPastFields(
  fields: PastFields,
  { startedAt, now, timeZone }: { startedAt: Timestamp | null; now: Timestamp; timeZone?: string },
): { past: PastDetails } | { problem: string } {
  const ended = readDateFields(fields.ended)
  if ('problem' in ended) return ended
  const problem = ended.date === null ? null : endedOnProblem(ended.date, startedAt, now, timeZone)
  if (problem !== null) return { problem }
  const played = parseHours(fields.hours)
  if ('problem' in played) return played
  return { past: { endedOn: ended.date, minutes: played.minutes, tier: fields.tier, reviewText: fields.review.trim() } }
}

/** Whether a stored draft's value really is this part of the form. */
export function isPastFields(value: unknown): value is PastFields {
  const v = value as PastFields | null | undefined
  return (
    typeof v?.hours === 'string' && typeof v.review === 'string' && isDateFields(v.ended) &&
    PLAYTHROUGH_OUTCOMES.includes(v.outcome) && (v.tier === null || TIERS.includes(v.tier))
  )
}
