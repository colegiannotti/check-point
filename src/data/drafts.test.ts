import { describe, expect, it, vi } from 'vitest'
import { emptyAddGame, type CheckpointDraft, type NewEntryDraft, type StopDraft } from '../logic'
import { createDraftStore, type DraftStorage } from './drafts'

function memoryStorage(): DraftStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}
const note: NewEntryDraft = { gameId: 'g', text: 'Half a no', type: null, startedAt: '2026-12-22T20:00:00.000Z' }
const edit = { text: 'Half an ed', type: null, sessionId: null }

describe('draft store', () => {
  it('a new store on the same storage (a reload) reads the drafts back', () => {
    const storage = memoryStorage()
    const store = createDraftStore(() => storage)
    store.setNew(note)
    store.setEdit('e1', edit)
    const reloaded = createDraftStore(() => storage)
    expect(reloaded.getNew()).toEqual(note)
    expect(reloaded.getEdit('e1')).toEqual(edit)
    expect(reloaded.getEdit('e2')).toBeNull()
  })

  it('keeps the Add Game form, also through a reload', () => {
    const storage = memoryStorage()
    const store = createDraftStore(() => storage)
    expect(store.getAddGame()).toBeNull()
    const typed = { ...emptyAddGame('upNext'), title: 'Tun' }
    store.setAddGame(typed)
    expect(createDraftStore(() => storage).getAddGame()).toEqual(typed)
    store.setAddGame(null)
    expect(storage.data.size).toBe(0)
  })

  it('null removes a draft from storage', () => {
    const storage = memoryStorage()
    const store = createDraftStore(() => storage)
    store.setNew(note)
    store.setEdit('e1', edit)
    store.setNew(null)
    store.setEdit('e1', null)
    expect(store.getNew()).toBeNull()
    expect(storage.data.size).toBe(0)
  })

  it('tells subscribers, and returns the same object until something changes', () => {
    const store = createDraftStore(memoryStorage)
    const listener = vi.fn()
    const stop = store.subscribe(listener)
    store.setNew(note)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.getNew()).toBe(store.getNew())
    stop()
    store.setNew(null)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('with storage full or blocked, keeps the draft in memory and says it is not safe', () => {
    const full = { ...memoryStorage(), setItem: () => { throw new Error('QuotaExceededError') } }
    const store = createDraftStore(() => full)
    expect(store.isSafe()).toBe(true)
    store.setNew(note)
    expect(store.getNew()).toEqual(note)
    expect(store.isSafe()).toBe(false)

    const blocked = createDraftStore(() => { throw new Error('SecurityError') })
    expect(blocked.getNew()).toBeNull()
    blocked.setNew(note)
    expect(blocked.getNew()).toEqual(note)
    expect(blocked.isSafe()).toBe(false)
  })

  it('keeps one stop draft per session, across a reload', () => {
    const storage = memoryStorage()
    const store = createDraftStore(() => storage)
    const stop = (sessionId: string, text: string): StopDraft => ({
      sessionId, text, startedAt: '2026-12-22T20:00:00.000Z', clock: { hours: '', minutes: '' }, useClockLength: false,
    })
    store.setStop('s1', stop('s1', 'a'))
    store.setStop('s2', stop('s2', 'b'))
    store.setStop('s1', stop('s1', 'ab'))
    expect(store.getStops()).toBe(store.getStops())
    const reloaded = createDraftStore(() => storage)
    expect(reloaded.getStop('s1')?.text).toBe('ab')
    expect(reloaded.getStops()).toHaveLength(2)
    reloaded.setStop('s1', null)
    reloaded.setStop('s2', null)
    expect(reloaded.getStop('s1')).toBeNull()
    expect(storage.data.size).toBe(0)
  })

  it('keeps one checkpoint draft per playthrough, across a reload, apart from the stop drafts', () => {
    const storage = memoryStorage()
    const store = createDraftStore(() => storage)
    const typed = (playthroughId: string, text: string): CheckpointDraft => ({
      playthroughId, text, startedAt: '2026-12-22T20:00:00.000Z', asks: null, fields: { hours: '', minutes: '' }, filledAt: null,
    })
    store.setCheckpoint('p1', typed('p1', 'a'))
    store.setCheckpoint('p2', typed('p2', 'b'))
    store.setCheckpoint('p1', typed('p1', 'ab'))
    expect(store.getCheckpoints()).toBe(store.getCheckpoints())
    const reloaded = createDraftStore(() => storage)
    expect(reloaded.getCheckpoint('p1')?.text).toBe('ab')
    expect(reloaded.getCheckpoints()).toHaveLength(2)
    expect(reloaded.getStops()).toEqual([])
    reloaded.setCheckpoint('p1', null)
    reloaded.setCheckpoint('p2', null)
    expect(storage.data.size).toBe(0)
  })
})
