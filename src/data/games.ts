// Adding a game, and stage moves: the rules in src/logic (addGame.ts,
// stages.ts) applied to the database.
// Reached as repos.games.add / undoAdd / startPlaying / finish / drop / shelve / moveTo /
// placeInQueue / undoMove, next to the standard calls.
//
// Each move is one transaction, so a game can't be finished with its session
// still running. Each returns a StageMove: how things were, for its Undo.
// A move the rules don't allow is refused and writes nothing.

import {
  planEnd,
  planPlaceInQueue,
  planPlay,
  planShelve,
  platformRun,
  editableGame,
  endedOnProblem,
  pastOutcomes,
  sameTitleText,
  type CalendarDate,
  type Game,
  type GameEdit,
  type Id,
  type LifecycleStage,
  type NewGameInput,
  type Playthrough,
  type PlaythroughOutcome,
  type Resume,
  type Session,
  type ShelfStage,
  type Timestamp,
} from '../logic'
import { DataIntegrityError, RecordNotFoundError, SameTitleError } from './errors'
import type { ClockReadingsRepo } from './clockReadings'
import type { Repo } from './repo'
import type { SessionCommands } from './sessions'
import type { SettingsRepo } from './settings'

/** What a stage move changed, as it was before, for its Undo. */
export interface StageMove {
  gameId: Id
  /** The stage it moved to. Undo refuses once the game has left it. */
  to: LifecycleStage
  /** The game, and any queued games that got a new number. */
  games: Pick<Game, 'id' | 'stage' | 'upNextPosition'>[]
  playthroughs: Pick<Playthrough, 'id' | 'endedAt' | 'endedOn' | 'outcome'>[]
  newPlaythroughId: Id | null
  /** The running session the move ended, with the end time it got. */
  endedSession: Pick<Session, 'id' | 'endedAt'> | null
  unpinned: boolean
}

export interface AddedGame {
  gameId: Id
  /** The clock time that holds a past game's hours, or null. */
  readingId: Id | null
}

export interface GameCommands {
  /**
   * Adds a game by hand. Up next puts it at the end of the queue; playing opens
   * a playthrough, as Start playing does. A title I already have is refused
   * with SameTitleError until `confirmed`.
   * Finished and dropped are for a game I already played: one run that is over,
   * with `past` as far as I know it, its hours saved as a clock time.
   */
  add(input: NewGameInput, options?: { confirmed?: boolean }): Promise<AddedGame>
  /** Removes a game just added. Refused once something is logged on it; `readingId` is the clock time add saved. */
  undoAdd(id: Id, added?: Pick<AddedGame, 'readingId'>): Promise<void>
  /**
   * Changes a saved game (editGame.ts says what can). A title another game has
   * is refused with SameTitleError until `confirmed`.
   */
  edit(id: Id, changes: GameEdit, options?: { confirmed?: boolean }): Promise<void>
  /**
   * The game moves to playing and leaves the up-next queue. It goes on with its
   * open playthrough, or a new one opens now, which makes the game current.
   * After a drop it needs `resume` (asksToContinue in src/logic says when).
   */
  startPlaying(id: Id, resume?: Resume): Promise<StageMove>
  /** Closes the playthrough, ends the running session, removes the pin. Refused for an endless game. */
  finish(id: Id): Promise<StageMove>
  /** The same, as dropped. On an endless game this is "Retired". */
  drop(id: Id): Promise<StageMove>
  /** To a break, the end of the queue, the backlog or the watchlist. The playthrough stays open. */
  shelve(id: Id, to: ShelfStage): Promise<StageMove>
  /** Any of the above, picked by the stage it goes to: for a screen that lists the moves. */
  moveTo(id: Id, to: LifecycleStage, resume?: Resume): Promise<StageMove>
  /** Puts a queued game at a place in the queue (0 = first). */
  placeInQueue(id: Id, index: number): Promise<void>
  /**
   * Takes a move back. Refused once the game has moved again, or when something
   * was logged on the playthrough the move opened. A session or pin that is
   * newer than the move stays.
   */
  undoMove(move: StageMove): Promise<void>
}

interface Deps {
  games: Repo<'games'>
  playthroughs: Repo<'playthroughs'>
  sessions: Repo<'sessions'> & Pick<SessionCommands, 'end'>
  clockReadings: ClockReadingsRepo
  logEntries: Repo<'logEntries'>
  settings: SettingsRepo
  now: () => Timestamp
  inTransaction: <R>(fn: () => Promise<R>) => Promise<R>
}

/** Run a stage rule; its refusal (plain Error) becomes a DataIntegrityError. */
function rule<R>(fn: () => R): R {
  try {
    return fn()
  } catch (error) {
    throw new DataIntegrityError(`games: ${(error as Error).message}`)
  }
}

export function createGameCommands(deps: Deps): GameCommands {
  const { games, playthroughs, sessions, clockReadings, logEntries, settings, now, inTransaction } = deps

  async function getLive(id: Id): Promise<Game> {
    const game = await games.get(id)
    if (!game) throw new RecordNotFoundError('games', id)
    return game
  }

  const before = ({ id, stage, upNextPosition }: Game) => ({ id, stage, upNextPosition })

  /** I stopped playing this game: end its running session and remove its pin. */
  async function stop(gameId: Id, runs: Playthrough[], time: Timestamp) {
    const runIds = new Set(runs.map((p) => p.id))
    const open = (await sessions.list()).find((s) => s.endedAt === null && runIds.has(s.playthroughId))
    const ended = open ? await sessions.end(open.id, { endedAt: time }) : null
    const unpinned = (await settings.get()).pinnedGameId === gameId
    if (unpinned) await settings.update({ pinnedGameId: null })
    return { endedSession: ended && { id: ended.id, endedAt: ended.endedAt }, unpinned }
  }

  function end(id: Id, outcome: PlaythroughOutcome): Promise<StageMove> {
    return inTransaction(async () => {
      const time = now()
      const game = await getLive(id)
      const runs = await playthroughs.listBy('gameId', id)
      const plan = rule(() => planEnd(game, runs, time, outcome))
      const stopped = await stop(id, runs, time)
      for (const runId of plan.endRunIds) await playthroughs.update(runId, plan.runChanges)
      await games.update(id, plan.gameChanges)
      return {
        gameId: id,
        to: outcome,
        games: [before(game)],
        playthroughs: plan.endRunIds.map((runId) => ({ id: runId, endedAt: null, endedOn: null, outcome: null })),
        newPlaythroughId: null,
        ...stopped,
      }
    })
  }

  /** Sessions, clock times or notes on this playthrough? */
  async function loggedOn(runId: Id, except: Id | null = null): Promise<boolean> {
    const logged = await Promise.all([
      sessions.listBy('playthroughId', runId),
      clockReadings.listBy('playthroughId', runId),
      logEntries.listBy('playthroughId', runId),
    ])
    return logged.some((records) => records.some((r) => r.id !== except))
  }

  async function checkTitle(title: string, confirmed: boolean, self?: Id) {
    const doubt = sameTitleText((await games.list()).filter((g) => g.id !== self), title)
    if (doubt !== null && !confirmed) throw new SameTitleError(doubt)
  }

  /** What a past run's end may be: an outcome this game can have, and a day that has been. */
  function checkEnd(endless: boolean, outcome: PlaythroughOutcome, stored: Playthrough | null, endedOn: CalendarDate | null | undefined) {
    if (!pastOutcomes(endless, stored?.outcome ?? undefined).includes(outcome)) {
      throw new DataIntegrityError("games: an endless game can't be finished")
    }
    const problem = endedOn == null ? null : endedOnProblem(endedOn, stored?.startedAt ?? null, now())
    if (problem !== null) throw new DataIntegrityError(`games: ${problem}`)
  }

  const saveHours = async (playthroughId: Id, minutes: number) =>
    (await clockReadings.record({ playthroughId, sessionId: null, inGameMinutes: minutes, takenAt: now(), source: 'manual' })).id

  const commands: GameCommands = {
    add({ title, platform, stage, releaseDate, endless, past }, { confirmed = false } = {}) {
      return inTransaction(async () => {
        await checkTitle(title, confirmed)
        const outcome = stage === 'finished' || stage === 'dropped' ? stage : null
        if (outcome !== null) checkEnd(endless, outcome, null, past?.endedOn)
        const moves = stage === 'upNext' || stage === 'playing'
        const { id } = await games.create({
          title: title.trim(),
          platform: outcome === null ? platform : null, // where I played it is on the run
          // From here the stage rules take over, so a new game queues or starts like any other.
          stage: moves ? 'backlog' : stage,
          releaseDate,
          endless,
          coverArtUrl: null,
          upNextPosition: null,
          dayOne: false,
          completionGoal: 'none',
          trophyProgressPercent: null,
          missableNotes: '',
          reviewText: past?.reviewText ?? '',
          tier: past?.tier ?? null,
          loggingStyle: null,
        })
        if (moves) await commands.moveTo(id, stage)
        if (outcome === null) return { gameId: id, readingId: null }
        const run = await playthroughs.create({
          gameId: id, platform, label: '', startedAt: null, endedAt: null, endedOn: past?.endedOn ?? null, outcome,
        })
        return { gameId: id, readingId: past?.minutes == null ? null : await saveHours(run.id, past.minutes) }
      })
    },

    undoAdd(id, { readingId } = { readingId: null }) {
      return inTransaction(async () => {
        const game = await getLive(id)
        const runs = await playthroughs.listBy('gameId', id)
        const onRuns = await Promise.all(runs.map((p) => loggedOn(p.id, readingId)))
        // Deleting the game would take these with it.
        if (onRuns.includes(true) || (await logEntries.listBy('gameId', id)).length > 0) {
          throw new DataIntegrityError(`games: you've logged something on "${game.title}" since, so adding it can't be undone`)
        }
        await games.softDelete(id)
      })
    },

    edit(id, { title, platform, releaseDate, endless, past }, { confirmed = false } = {}) {
      return inTransaction(async () => {
        const editable = editableGame(id, {
          games: await games.list(),
          playthroughs: await playthroughs.list(),
          sessions: await sessions.list(),
          clockReadings: await clockReadings.list(),
          entries: [],
        })
        if (editable === null) throw new RecordNotFoundError('games', id)
        const { game, pastRun, hours } = editable
        if (title !== undefined) await checkTitle(title, confirmed, id)
        await games.update(id, {
          ...(title !== undefined && { title: title.trim() }),
          ...(releaseDate !== undefined && { releaseDate }),
          ...(endless !== undefined && { endless }),
        })

        if (platform !== undefined) {
          const run = platformRun(game, await playthroughs.listBy('gameId', id))
          if (run !== null) await playthroughs.update(run.id, { platform })
          // The plan follows when it said the same; another plan, for the next run, stays.
          if (run === null || game.platform === editable.platform) await games.update(id, { platform })
        }

        if (past === undefined) return
        if (pastRun === null) {
          throw new DataIntegrityError(`games: "${game.title}" wasn't played before it was added, so its end can't be edited`)
        }
        const { outcome = pastRun.outcome!, endedOn, minutes, tier, reviewText } = past
        checkEnd(endless ?? game.endless, outcome, pastRun, endedOn)
        // A date I typed replaces the exact end: the two can't both be right.
        await playthroughs.update(pastRun.id, { outcome, ...(endedOn !== undefined && { endedOn, endedAt: null }) })
        await games.update(id, {
          stage: outcome,
          ...(tier !== undefined && { tier }),
          ...(reviewText !== undefined && { reviewText }),
        })
        if (minutes !== undefined) {
          if (hours === null) throw new DataIntegrityError(`games: "${game.title}" has sessions or clock times, so its hours can't be replaced`)
          if (hours.readingId !== null) await clockReadings.softDelete(hours.readingId)
          if (minutes !== null) await saveHours(pastRun.id, minutes)
        }
      })
    },

    startPlaying(id, resume) {
      return inTransaction(async () => {
        const game = await getLive(id)
        const runs = await playthroughs.listBy('gameId', id)
        const plan = rule(() => planPlay(game, runs, now(), resume))
        const reopened = runs.filter((p) => p.id === plan.reopenId)
        for (const p of reopened) await playthroughs.update(p.id, { endedAt: null, endedOn: null, outcome: null })
        const created = plan.newPlaythrough ? await playthroughs.create(plan.newPlaythrough) : null
        await games.update(id, plan.gameChanges)
        return {
          gameId: id,
          to: 'playing',
          games: [before(game)],
          playthroughs: reopened.map(({ id: runId, endedAt, endedOn, outcome }) => ({ id: runId, endedAt, endedOn, outcome })),
          newPlaythroughId: created?.id ?? null,
          endedSession: null,
          unpinned: false,
        }
      })
    },

    finish: (id) => end(id, 'finished'),
    drop: (id) => end(id, 'dropped'),

    shelve(id, to) {
      return inTransaction(async () => {
        const game = await getLive(id)
        const runs = await playthroughs.listBy('gameId', id)
        const all = await games.list()
        const plan = rule(() => planShelve(game, runs, all, to))
        const stopped = plan.stops ? await stop(id, runs, now()) : { endedSession: null, unpinned: false }
        for (const { id: other, upNextPosition } of plan.queueChanges) await games.update(other, { upNextPosition })
        await games.update(id, plan.gameChanges)
        const renumbered = new Set(plan.queueChanges.map((c) => c.id))
        return {
          gameId: id,
          to,
          games: [game, ...all.filter((g) => renumbered.has(g.id))].map(before),
          playthroughs: [],
          newPlaythroughId: null,
          ...stopped,
        }
      })
    },

    moveTo(id, to, resume) {
      switch (to) {
        case 'playing':
          return commands.startPlaying(id, resume)
        case 'finished':
        case 'dropped':
          return end(id, to)
        default:
          return commands.shelve(id, to)
      }
    },

    placeInQueue(id, index) {
      return inTransaction(async () => {
        const all = await games.list()
        const changes = rule(() => planPlaceInQueue(all, id, index))
        for (const { id: changed, upNextPosition } of changes) await games.update(changed, { upNextPosition })
      })
    },

    undoMove(move) {
      return inTransaction(async () => {
        const game = await getLive(move.gameId)
        if (game.stage !== move.to) {
          throw new DataIntegrityError(`games: "${game.title}" has moved again, so this move can't be undone`)
        }

        const runId = move.newPlaythroughId
        if (runId !== null) {
          // Deleting the playthrough would take these with it.
          if (await loggedOn(runId)) {
            throw new DataIntegrityError(`games: you've logged something on "${game.title}" since, so this move can't be undone`)
          }
          await playthroughs.softDelete(runId)
        }

        for (const { id, ...changes } of move.playthroughs) await playthroughs.update(id, changes)
        for (const { id, stage, upNextPosition } of move.games) {
          if (id === move.gameId) await games.update(id, { stage, upNextPosition })
          // A game that has left the queue since has no place to get back.
          else if ((await games.get(id))?.stage === 'upNext') await games.update(id, { upNextPosition })
        }

        if (move.endedSession) {
          const { id, endedAt } = move.endedSession
          const session = await sessions.get(id)
          const anotherOpen = (await sessions.list()).some((s) => s.endedAt === null)
          // An end time I've changed since is my answer, so it stays.
          if (session && session.endedAt === endedAt && !anotherOpen) {
            await sessions.update(id, { endedAt: null, endState: 'known' })
          }
        }
        if (move.unpinned && (await settings.get()).pinnedGameId === null) {
          await settings.update({ pinnedGameId: move.gameId })
        }
      })
    },
  }
  return commands
}
