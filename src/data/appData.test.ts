// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { getAppData } from './appData'
import { DB_NAME } from './db'

describe('getAppData', () => {
  it('opens the one app database, the same instance every call', () => {
    const first = getAppData()
    expect(first.db.name).toBe(DB_NAME)
    expect(getAppData()).toBe(first)
  })
})
