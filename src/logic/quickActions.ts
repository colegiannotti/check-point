// Home's quick-action row: what state each button is in. See SPEC.md
// "Home screen detail" (bottom half) and Decided (P2.5).
//
// Session button (left):
// - End: a session is open (live, not ended, auto-close deadline not passed).
//   It ends that session, even if it belongs to another game than the current
//   one (a pin) or no game is current. Several open (shouldn't happen): the
//   latest started.
// - Start: no session open, and the current game has an open playthrough.
//   A session past its auto-close deadline counts as closed, the same rule
//   repos.sessions.start/end apply, so the button never offers End on a
//   session the app would treat as over.
// - Checkpoint: takes Start's place when the current game is logged "Only when I
//   stop" (P2.19). It opens a screen; nothing is running, so nothing ends.
// - Weekly: takes Start's place for a game logged "Once a week" (P2.22). It opens
//   the check-in, which asks about every such game, so it names none.
// - Unavailable: no current game, or it has no open playthrough to attach to.
//
// New Entry (center): enabled only with a current game, because saving an
// entry attaches it to the current game (logEntries.add refuses otherwise).
//
// Achievements (right) is always available, so it isn't modelled here.

import { openPlaythrough } from './logEntries'
import { isPastAutoClose, openSessions } from './sessions'
import { loggingStyleOf } from './settings'
import type { Game, Id, LoggingStyle, Playthrough, Session, Timestamp } from './types'

export interface QuickActionsInput {
  /** From currentGameId(); null = Home shows the empty state. */
  currentGameId: Id | null
  games: readonly Game[]
  /** The setting, for a game without its own choice. */
  loggingStyle: LoggingStyle
  playthroughs: readonly Playthrough[]
  sessions: readonly Session[]
  sessionMaxMinutes: number
}

export type QuickActionUnavailableReason = 'noGame' | 'noPlaythrough'

export type SessionAction =
  | { kind: 'start'; playthroughId: Id }
  | { kind: 'end'; sessionId: Id }
  | { kind: 'checkpoint'; playthroughId: Id }
  | { kind: 'weekly' }
  /** style: which button it would be. */
  | { kind: 'unavailable'; reason: QuickActionUnavailableReason; style: LoggingStyle }

export type NewEntryAction = { enabled: true } | { enabled: false; reason: 'noGame' }

export interface QuickActions {
  session: SessionAction
  newEntry: NewEntryAction
}

export function quickActions(input: QuickActionsInput, now: Timestamp): QuickActions {
  return { session: sessionAction(input, now), newEntry: newEntryAction(input) }
}

/** The session End would end, or null. */
export function runningSession(
  { sessions, sessionMaxMinutes }: Pick<QuickActionsInput, 'sessions' | 'sessionMaxMinutes'>,
  now: Timestamp,
): Session | null {
  const running = openSessions(sessions).filter((s) => !isPastAutoClose(s, now, sessionMaxMinutes))
  return running.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0] ?? null
}

function sessionAction(input: QuickActionsInput, now: Timestamp): SessionAction {
  const running = runningSession(input, now)
  if (running !== null) return { kind: 'end', sessionId: running.id }

  const game = input.games.find((g) => g.id === input.currentGameId)
  const style = game === undefined ? input.loggingStyle : loggingStyleOf(game, input.loggingStyle)
  if (input.currentGameId === null) return { kind: 'unavailable', reason: 'noGame', style }
  const playthrough = openPlaythrough(input.currentGameId, input.playthroughs)
  if (playthrough === null) return { kind: 'unavailable', reason: 'noPlaythrough', style }
  if (style === 'weekly') return { kind: 'weekly' }
  return { kind: style === 'onStop' ? 'checkpoint' : 'start', playthroughId: playthrough.id }
}

function newEntryAction(input: QuickActionsInput): NewEntryAction {
  return input.currentGameId === null ? { enabled: false, reason: 'noGame' } : { enabled: true }
}
