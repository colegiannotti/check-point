import { describe, expect, it, vi } from 'vitest'
import type { NewEntryDraft } from '../logic'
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
})
