import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseImport } from '../logic'
import { createAutoBackup } from './autoBackup'
import { CheckpointDB } from './db'
import type { DraftStorage } from './drafts'
import { DropboxError, type Dropbox } from './dropbox'
import { createRepos } from './repo'

const game = (title: string) => ({
  title, coverArtUrl: null, stage: 'backlog' as const, upNextPosition: null, releaseDate: null, dayOne: false,
  completionGoal: 'none' as const, trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
})
function memoryStorage(): DraftStorage {
  const map = new Map<string, string>()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  }
}
function fakeDropbox() {
  let made = 0
  return {
    newVerifier: () => `verifier-${++made}`,
    connectUrl: async (verifier: string) => `https://dropbox.test/${verifier}`,
    finishConnecting: vi.fn<Dropbox['finishConnecting']>(async () => 'lasting'),
    upload: vi.fn<Dropbox['upload']>(async () => {}),
  }
}

let db: CheckpointDB
let storage: DraftStorage
let dropbox: ReturnType<typeof fakeDropbox>
let now: string
beforeEach(() => {
  db = new CheckpointDB(`auto-backup-${crypto.randomUUID()}`)
  storage = memoryStorage()
  dropbox = fakeDropbox()
  now = '2026-12-30T18:00:00.000Z'
})
afterEach(() => db.delete())

const make = () =>
  createAutoBackup({ db, dropbox, target: 'live', appVersion: '1', now: () => now, getStorage: () => storage, quietMs: 20 })
const add = (title: string) => createRepos(db).games.create(game(title))
async function connected() {
  const backup = make()
  await backup.startConnecting()
  await backup.finishConnecting('code')
  await backup.run()
  dropbox.upload.mockClear()
  return backup
}
const titles = (call: number) => parseImport(dropbox.upload.mock.calls[call][2]).tables.games.map((g) => g.title).sort()

describe('connecting', () => {
  it('backs up straight away', async () => {
    await add('Silksong')
    const backup = make()
    expect(backup.get().connected).toBe(false)
    await backup.startConnecting()
    expect(backup.get().connectUrl).toBe('https://dropbox.test/verifier-1')
    await backup.finishConnecting('code')
    expect(dropbox.finishConnecting).toHaveBeenCalledWith('code', 'verifier-1')
    await backup.run()
    expect(backup.get()).toMatchObject({ connected: true, connectUrl: null, lastBackupAt: now, owedSince: null })
    expect(dropbox.upload).toHaveBeenCalledTimes(1)
    expect(titles(0)).toEqual(['Silksong'])
  })

  it('goes on where it was when iOS closed the app while I fetched the code', async () => {
    await make().startConnecting()
    const reopened = make()
    await vi.waitFor(() => expect(reopened.get().connectUrl).toBe('https://dropbox.test/verifier-1'))
    await reopened.finishConnecting('code')
    expect(dropbox.finishConnecting).toHaveBeenCalledWith('code', 'verifier-1')
  })

  it('stays unconnected after a wrong code, and I can paste another', async () => {
    const backup = make()
    await backup.startConnecting()
    dropbox.finishConnecting.mockRejectedValueOnce(new DropboxError('Get a new code', false))
    await expect(backup.finishConnecting('bad')).rejects.toThrow('Get a new code')
    expect(backup.get()).toMatchObject({ connected: false, connectUrl: 'https://dropbox.test/verifier-1' })
  })

  it('fails when the phone cannot keep the connection', async () => {
    const backup = make()
    await backup.startConnecting()
    storage.setItem = () => { throw new Error('full') }
    await expect(backup.finishConnecting('code')).rejects.toThrow(/storage/i)
    expect(backup.get().connected).toBe(false)
  })

  it('can be cancelled', async () => {
    const backup = make()
    await backup.startConnecting()
    backup.cancelConnecting()
    expect(backup.get().connectUrl).toBeNull()
  })

  it('disconnects, with an undo', async () => {
    const backup = await connected()
    const undo = backup.disconnect()
    await add('After')
    expect(await backup.run()).toBe('notConnected')
    expect(dropbox.upload).not.toHaveBeenCalled()
    undo()
    expect(await backup.run()).toBe('saved')
    expect(dropbox.upload.mock.calls[0][0]).toBe('lasting')
  })
})

describe('run', () => {
  it('uploads only when something changed', async () => {
    await add('One')
    const backup = await connected()
    expect(await backup.run()).toBe('upToDate')
    now = '2026-12-30T19:00:00.000Z'
    await add('Two')
    expect(await backup.run()).toBe('saved')
    expect(titles(0)).toEqual(['One', 'Two'])
    expect(await make().run()).toBe('upToDate') // also after a restart
    expect(dropbox.upload).toHaveBeenCalledTimes(1)
  })

  it('uploads anyway when I ask for it', async () => {
    await add('One')
    const backup = await connected()
    expect(await backup.run({ force: true })).toBe('saved')
    expect(dropbox.upload).toHaveBeenCalledTimes(1)
  })

  it('never uploads an empty journal, not even when asked', async () => {
    const backup = await connected()
    expect(await backup.run({ force: true })).toBe('empty')
    expect(dropbox.upload).not.toHaveBeenCalled()
  })

  it('replaces the file of the same day, and starts a new one the next day', async () => {
    await add('One')
    const backup = await connected()
    await backup.run({ force: true })
    await backup.run({ force: true })
    now = '2027-01-01T18:00:00.000Z'
    await backup.run({ force: true })
    const paths = dropbox.upload.mock.calls.map((c) => c[1])
    expect(paths[0]).toBe(paths[1])
    expect(paths[2]).not.toBe(paths[0])
  })

  it('leaves the old files alone after connecting again', async () => {
    await add('One')
    const backup = await connected()
    await backup.run({ force: true })
    storage = memoryStorage() // iOS cleared the app
    await db.games.clear()
    await add('Only this')
    const again = make()
    await again.startConnecting()
    await again.finishConnecting('code')
    await again.run()
    const paths = dropbox.upload.mock.calls.map((c) => c[1])
    expect(paths.at(-1)).not.toBe(paths[0])
  })

  it('keeps count of how long changes have waited, from the first one that failed', async () => {
    await add('One')
    const backup = await connected()
    dropbox.upload.mockRejectedValue(new DropboxError("Can't reach Dropbox", false))
    now = '2026-12-31T10:00:00.000Z'
    await add('Two')
    expect(await backup.run()).toBe('failed')
    expect(backup.get()).toMatchObject({ owedSince: now, problem: "Can't reach Dropbox", connected: true })
    const first = now
    now = '2027-01-02T10:00:00.000Z'
    expect(await backup.run()).toBe('failed')
    expect(backup.get()).toMatchObject({ owedSince: first, lastBackupAt: '2026-12-30T18:00:00.000Z' })
    dropbox.upload.mockResolvedValue(undefined)
    expect(await backup.run()).toBe('saved')
    expect(backup.get()).toMatchObject({ owedSince: null, problem: null, lastBackupAt: now })
  })

  it('counts the wait without a connection too', async () => {
    await add('One')
    const backup = make()
    expect(await backup.run()).toBe('notConnected')
    expect(backup.get()).toMatchObject({ owedSince: now, lastBackupAt: null })
  })

  it('stops trying once Dropbox refuses, until I connect again', async () => {
    await add('One')
    const backup = await connected()
    dropbox.upload.mockRejectedValueOnce(new DropboxError('Connect again', true))
    await add('Two')
    expect(await backup.run()).toBe('failed')
    expect(backup.get()).toMatchObject({ refused: true, connected: true })
    expect(make().get().refused).toBe(true)
    await backup.run()
    expect(dropbox.upload).toHaveBeenCalledTimes(1)
    await backup.startConnecting()
    await backup.finishConnecting('code')
    expect(await backup.run()).toBe('upToDate') // finishing already backed up
    expect(backup.get().refused).toBe(false)
    expect(titles(1)).toEqual(['One', 'Two'])
  })

  it('goes again when something changed during an upload', async () => {
    await add('One')
    const backup = await connected()
    let finish = () => {}
    dropbox.upload.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    const first = backup.run({ force: true })
    await vi.waitFor(() => expect(dropbox.upload).toHaveBeenCalledTimes(1))
    expect(backup.get().running).toBe(true)
    await add('Two')
    const second = backup.run()
    finish()
    await Promise.all([first, second])
    expect(dropbox.upload).toHaveBeenCalledTimes(2)
    expect(titles(1)).toEqual(['One', 'Two'])
    expect(backup.get().running).toBe(false)
  })

  it('does not note a backup for a connection that was dropped meanwhile', async () => {
    await add('One')
    const backup = await connected()
    const before = backup.get().lastBackupAt
    dropbox.upload.mockImplementationOnce(async () => void backup.disconnect())
    now = '2026-12-31T18:00:00.000Z'
    await backup.run({ force: true })
    expect(backup.get()).toMatchObject({ connected: false, lastBackupAt: before })
  })
})

describe('watchJournal', () => {
  it('backs up once after a burst of changes', async () => {
    const backup = await connected()
    const stop = backup.watchJournal()
    await add('One')
    await add('Two')
    await vi.waitFor(() => expect(dropbox.upload).toHaveBeenCalled())
    expect(titles(0)).toEqual(['One', 'Two'])
    expect(dropbox.upload).toHaveBeenCalledTimes(1)
    stop()
    await add('Three')
    await new Promise((r) => setTimeout(r, 80))
    expect(dropbox.upload).toHaveBeenCalledTimes(1)
  })
})
