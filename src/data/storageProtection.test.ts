import { describe, expect, it, vi } from 'vitest'
import { protectStorage } from './storageProtection'

const browser = (persisted: boolean, granted: boolean) => ({
  persisted: vi.fn(async () => persisted),
  persist: vi.fn(async () => granted),
})

describe('protectStorage', () => {
  it('asks the browser, and reports its answer', async () => {
    expect(await protectStorage(browser(false, true))).toBe('protected')
    expect(await protectStorage(browser(false, false))).toBe('notProtected')
  })

  it("doesn't ask again once it's protected", async () => {
    const storage = browser(true, false)
    expect(await protectStorage(storage)).toBe('protected')
    expect(storage.persist).not.toHaveBeenCalled()
  })

  it('counts as not protected when the browser has no such thing, or fails', async () => {
    expect(await protectStorage(undefined)).toBe('notProtected')
    const broken = { ...browser(false, true), persist: vi.fn(async () => Promise.reject(new Error('no'))) }
    expect(await protectStorage(broken)).toBe('notProtected')
  })
})
