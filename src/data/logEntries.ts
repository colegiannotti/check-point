// Log entry calls: the log entry rules (src/logic/logEntries.ts) applied to
// the database. Reached as repos.logEntries.add / edit, next to the standard
// calls. Delete and Undo are the standard softDelete / restore.
//
// Each call runs in one transaction, so the records it reads to decide where a
// note goes can't change before the note is written. repo.ts still checks
// every link on the write itself (gameId vs playthrough vs session agree).

import {
  cleanEntryText,
  currentGameId,
  planEntryDone,
  planEntrySessionChange,
  planEntryTarget,
  planEntryTypeChange,
  type Id,
  type LogEntry,
  type LogEntryType,
  type Timestamp,
} from '../logic'
import { DataIntegrityError, RecordNotFoundError } from './errors'
import type { Repo } from './repo'
import type { SettingsRepo } from './settings'

export interface NewEntryInput {
  text: string
  type?: LogEntryType | null
  /** The game to write to. Omitted = the current game (the New Entry button). */
  gameId?: Id
  /** When the note was started, for a draft finished later. Omitted = now. */
  startedAt?: Timestamp
}

export interface EntryEdit {
  text?: string
  type?: LogEntryType | null
  /** Move the note to another session of the same game, or null for no session. */
  sessionId?: Id | null
}

export interface LogEntryCommands {
  /**
   * Save a new note, dated when it was started. Attaches to the game's session
   * running at that time if there is one, else its open playthrough if any. Never starts a session.
   * Refused when no game is given and there is no current game, or the text is blank.
   */
  add(input: NewEntryInput): Promise<LogEntry>
  /**
   * Change a note's text, type or session. A new session also sets its
   * playthrough; a new type clears the done mark.
   */
  edit(id: Id, changes: EntryEdit): Promise<LogEntry>
  /** Mark a next-session note done (now), or not done. Refused for other notes. */
  setDone(id: Id, done: boolean): Promise<LogEntry>
}

interface Deps {
  games: Repo<'games'>
  playthroughs: Repo<'playthroughs'>
  sessions: Repo<'sessions'>
  clockReadings: Pick<Repo<'clockReadings'>, 'list'>
  logEntries: Repo<'logEntries'>
  settings: SettingsRepo
  now: () => Timestamp
  inTransaction: <R>(fn: () => Promise<R>) => Promise<R>
}

/** Run a log entry rule; its refusal (plain Error) becomes a DataIntegrityError like every other data-layer refusal. */
function rule<R>(fn: () => R): R {
  try {
    return fn()
  } catch (error) {
    throw new DataIntegrityError(`logEntries: ${(error as Error).message}`)
  }
}

export function createLogEntryCommands(deps: Deps): LogEntryCommands {
  const { games, playthroughs, sessions, clockReadings, logEntries, settings, now, inTransaction } = deps

  return {
    add(input) {
      return inTransaction(async () => {
        const text = rule(() => cleanEntryText(input.text))
        const { sessionMaxMinutes, pinnedGameId } = await settings.get()
        const allPlaythroughs = await playthroughs.list()
        const allSessions = await sessions.list()

        let gameId = input.gameId ?? null
        if (gameId === null) {
          gameId = currentGameId({
            games: await games.list(),
            playthroughs: allPlaythroughs,
            sessions: allSessions,
            entries: await logEntries.list(),
            clockReadings: await clockReadings.list(),
            pinnedGameId,
          })
          if (gameId === null) throw new DataIntegrityError('logEntries: there is no current game to write to')
        }

        // ISO UTC strings compare in time order. Never in the future, in case the phone's clock was changed.
        const savedAt = now()
        const stamp = input.startedAt !== undefined && input.startedAt < savedAt ? input.startedAt : savedAt
        const target = planEntryTarget({
          gameId,
          playthroughs: allPlaythroughs,
          sessions: allSessions,
          now: stamp,
          maxMinutes: sessionMaxMinutes,
        })
        return logEntries.create({ ...target, loggedAt: stamp, text, type: input.type ?? null, doneAt: null })
      })
    },

    edit(id, changes) {
      return inTransaction(async () => {
        const entry = await logEntries.get(id)
        if (!entry) throw new RecordNotFoundError('logEntries', id)

        const update: Partial<Pick<LogEntry, 'text' | 'type' | 'doneAt' | 'playthroughId' | 'sessionId'>> = {}
        if (changes.text !== undefined) update.text = rule(() => cleanEntryText(changes.text as string))
        if (changes.type !== undefined) Object.assign(update, planEntryTypeChange(entry, changes.type))
        if (changes.sessionId !== undefined) {
          const sessionId = changes.sessionId
          const all = await sessions.list()
          const runs = await playthroughs.list()
          Object.assign(update, rule(() => planEntrySessionChange(entry, sessionId, all, runs)))
        }
        return logEntries.update(id, update)
      })
    },

    setDone(id, done) {
      return inTransaction(async () => {
        const entry = await logEntries.get(id)
        if (!entry) throw new RecordNotFoundError('logEntries', id)
        return logEntries.update(id, rule(() => planEntryDone(entry, done, now())))
      })
    },
  }
}
