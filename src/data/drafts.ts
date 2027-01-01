// Where drafts live: the browser's localStorage, not the database (P2.15).
//
// A localStorage write is finished before the next line runs, so the text is
// safe on every keystroke even if iOS closes the app a moment later; a
// database write finishes later. Drafts are not records, so they need no
// schema version and stay out of the export file.
//
// The store is also what the forms show: it keeps the drafts in memory, and
// tells subscribers about every change. If storage is full or blocked, the
// drafts still work until the app closes, and isSafe() turns false so the
// form can say so.

import { readAddGameDraft, readCheckpointDrafts, readEditGameDraft, readEditDraft, readNewDraft, readStopDrafts, readWeeklyDraft, type AddGameDraft, type CheckpointDraft, type EditGameForm, type EntryDraft, type Id, type NewEntryDraft, type StopDraft, type WeeklyDraft } from '../logic'

export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface DraftStore {
  /** The New Entry draft. The same object until it changes. */
  getNew(): NewEntryDraft | null
  setNew(draft: NewEntryDraft | null): void
  /** The unfinished edit of an entry. The same object until it changes. */
  getEdit(entryId: Id): EntryDraft | null
  setEdit(entryId: Id, draft: EntryDraft | null): void
  /** What's typed on stop screens left without Done, oldest first. The same list until it changes. */
  getStops(): readonly StopDraft[]
  getStop(sessionId: Id): StopDraft | null
  setStop(sessionId: Id, draft: StopDraft | null): void
  /** What's typed on Checkpoint screens left without Done, oldest first. The same list until it changes. */
  getCheckpoints(): readonly CheckpointDraft[]
  getCheckpoint(playthroughId: Id): CheckpointDraft | null
  setCheckpoint(playthroughId: Id, draft: CheckpointDraft | null): void
  /** What's typed on the weekly check-in. The same object until it changes. */
  getWeekly(): WeeklyDraft | null
  setWeekly(draft: WeeklyDraft | null): void
  /** What's typed on Add Game. The same object until it changes. */
  getAddGame(): AddGameDraft | null
  setAddGame(draft: AddGameDraft | null): void
  /** The unfinished edit of a game. The same object until it changes. */
  getEditGame(gameId: Id): EditGameForm | null
  setEditGame(gameId: Id, draft: EditGameForm | null): void
  /** False when the last write failed: the text would not survive closing the app. */
  isSafe(): boolean
  /** Calls back after every change. Returns the function that stops it. */
  subscribe(listener: () => void): () => void
}

const NEW_KEY = 'checkpoint.draft.new'
const NO_STOPS: readonly StopDraft[] = []
const STOPS_KEY = 'checkpoint.draft.stops'
const NO_CHECKPOINTS: readonly CheckpointDraft[] = []
const CHECKPOINTS_KEY = 'checkpoint.draft.checkpoints'
const WEEKLY_KEY = 'checkpoint.draft.weekly'
const ADD_GAME_KEY = 'checkpoint.draft.addGame'
const editKey = (entryId: Id) => `checkpoint.draft.edit.${entryId}`

const editGameKey = (gameId: Id) => `checkpoint.draft.editGame.${gameId}`

/** getStorage is a function because merely touching localStorage throws when the browser blocks it. */
export function createDraftStore(getStorage: () => DraftStorage = () => localStorage): DraftStore {
  const cache = new Map<string, unknown>()
  const listeners = new Set<() => void>()
  let safe = true

  function read<D>(key: string, parse: (raw: string | null) => D | null): D | null {
    if (!cache.has(key)) {
      let raw: string | null = null
      try {
        raw = getStorage().getItem(key)
      } catch {
        // Blocked storage holds no draft. The first write reports it.
      }
      cache.set(key, parse(raw))
    }
    return cache.get(key) as D | null
  }

  function write(key: string, draft: unknown) {
    cache.set(key, draft)
    try {
      if (draft === null) getStorage().removeItem(key)
      else getStorage().setItem(key, JSON.stringify(draft))
      safe = true
    } catch {
      safe = false
    }
    for (const listener of listeners) listener()
  }

  const getStops = () => read<readonly StopDraft[]>(STOPS_KEY, readStopDrafts) ?? NO_STOPS
  const getCheckpoints = () => read<readonly CheckpointDraft[]>(CHECKPOINTS_KEY, readCheckpointDrafts) ?? NO_CHECKPOINTS

  /** A list without its last draft is removed. */
  const writeList = (key: string, list: readonly unknown[]) => write(key, list.length === 0 ? null : list)

  return {
    getNew: () => read(NEW_KEY, readNewDraft),
    setNew: (draft) => write(NEW_KEY, draft),
    getEdit: (entryId) => read(editKey(entryId), readEditDraft),
    setEdit: (entryId, draft) => write(editKey(entryId), draft),
    getStops,
    getStop: (sessionId) => getStops().find((d) => d.sessionId === sessionId) ?? null,
    setStop(sessionId, draft) {
      const others = getStops().filter((d) => d.sessionId !== sessionId)
      writeList(STOPS_KEY, draft === null ? others : [...others, draft])
    },
    getCheckpoints,
    getCheckpoint: (playthroughId) => getCheckpoints().find((d) => d.playthroughId === playthroughId) ?? null,
    setCheckpoint(playthroughId, draft) {
      const others = getCheckpoints().filter((d) => d.playthroughId !== playthroughId)
      writeList(CHECKPOINTS_KEY, draft === null ? others : [...others, draft])
    },
    getWeekly: () => read(WEEKLY_KEY, readWeeklyDraft),
    setWeekly: (draft) => write(WEEKLY_KEY, draft),
    getAddGame: () => read(ADD_GAME_KEY, readAddGameDraft),
    setAddGame: (draft) => write(ADD_GAME_KEY, draft),
    getEditGame: (gameId) => read(editGameKey(gameId), readEditGameDraft),
    setEditGame: (gameId, draft) => write(editGameKey(gameId), draft),
    isSafe: () => safe,
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}
