// The rule for "How long did you play?" on a checkpoint: which lengths look
// wrong, and why (P2.19). See SPEC.md "Two ways to log".
//
// Works like clockRule.ts: the data layer enforces it on every save
// (src/data/checkpoints.ts), screens show its text and pass on "Save anyway".
//
// - A length is a rough guess, so a few minutes too many are fine.
// - Playtime counts no minute twice, and none from before the latest clock time.
//   A length that reaches back into play I already logged adds less than it
//   says, so it's doubted.
// - So is a very long one: it may be a clock time typed into the wrong boxes.

import { CLOCK_SLACK_MINUTES } from './clockRule'
import { formatPlaytime } from './homeDashboard'
import { playthroughPlaytime, type PlaytimeInput } from './playtime'
import type { Id, Session, Timestamp } from './types'

const MINUTE_MS = 60_000
/** More than this in one go is worth asking about. */
const LONG_PLAY_MINUTES = 12 * 60

/** Lengths are whole minutes, at least 1. */
export function isPlayedMinutes(value: number): boolean {
  return Number.isInteger(value) && value >= 1
}

/** When play of this length that stopped at `endedAt` began. */
export function playedSince(endedAt: Timestamp, minutes: number): Timestamp {
  return new Date(Date.parse(endedAt) - minutes * MINUTE_MS).toISOString()
}

/** Why a length looks wrong, or null if it doesn't. */
export function lengthDoubtText(
  input: PlaytimeInput,
  playthroughId: Id,
  { minutes, endedAt }: { minutes: number; endedAt: Timestamp },
): string | null {
  if (minutes > LONG_PLAY_MINUTES) return `That’s ${formatPlaytime(minutes)} in one go. Is it a typo?`

  const played: Session = {
    id: '', createdAt: endedAt, updatedAt: endedAt, deletedAt: null,
    playthroughId, startedAt: playedSince(endedAt, minutes), endedAt, endState: 'known', stillPlayingAt: null,
  }
  const total = (sessions: readonly Session[]) => playthroughPlaytime(playthroughId, { ...input, sessions }, endedAt).totalMinutes
  const added = total([...input.sessions, played]) - total(input.sessions)
  return minutes - added > CLOCK_SLACK_MINUTES
    ? `Part of that overlaps play you already logged, so it adds only ${formatPlaytime(added)} to your playtime, not ${formatPlaytime(minutes)}.`
    : null
}
