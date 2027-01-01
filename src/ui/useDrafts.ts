// Drafts for a component: re-renders on every change to them (P2.15). The forms
// show the stored draft itself, so there is no second copy to keep in step.

import { useSyncExternalStore } from 'react'
import { getAppData } from '../data'
import type { AddGameDraft, CheckpointDraft, EditGameForm, EntryDraft, Id, NewEntryDraft, StopDraft, WeeklyDraft } from '../logic'

export function useNewDraft(): NewEntryDraft | null {
  const { drafts } = getAppData()
  return useSyncExternalStore(drafts.subscribe, drafts.getNew)
}

export function useEditDraft(entryId: Id): EntryDraft | null {
  const { drafts } = getAppData()
  return useSyncExternalStore(drafts.subscribe, () => drafts.getEdit(entryId))
}

export function useStopDrafts(): readonly StopDraft[] {
  const { drafts } = getAppData()
  return useSyncExternalStore(drafts.subscribe, drafts.getStops)
}

export function useCheckpointDrafts(): readonly CheckpointDraft[] {
  const { drafts } = getAppData()
  return useSyncExternalStore(drafts.subscribe, drafts.getCheckpoints)
}

export function useWeeklyDraft(): WeeklyDraft | null {
  const { drafts } = getAppData()
  return useSyncExternalStore(drafts.subscribe, drafts.getWeekly)
}

export function useAddGameDraft(): AddGameDraft | null {
  const { drafts } = getAppData()
  return useSyncExternalStore(drafts.subscribe, drafts.getAddGame)
}

export function useEditGameDraft(gameId: Id): EditGameForm | null {
  const { drafts } = getAppData()
  return useSyncExternalStore(drafts.subscribe, () => drafts.getEditGame(gameId))
}

/** What to tell me when drafts aren't surviving on this phone, or null. */
export function useDraftWarning(): string | null {
  const { drafts } = getAppData()
  const safe = useSyncExternalStore(drafts.subscribe, drafts.isSafe)
  return safe ? null : "Can't keep a copy while you type (storage is full or blocked). Save before you leave."
}
