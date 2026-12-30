// The automatic backup (P2.21): notices changes and sends the export file to
// Dropbox. The rules are in src/logic/autoBackup.ts, the requests in dropbox.ts.
//
// How it knows there is something to do: it compares a fingerprint (hash) of
// the whole journal with the one of the last backup. No "changed" flag that some
// save could forget to set, and a change made while the app couldn't upload is
// found at the next look.
//
// Its memory is in localStorage, like the drafts: it isn't part of the journal,
// so it needs no schema version, and the Dropbox key can't end up in an export.

import {
  backupPath,
  exportToJson,
  hasNoRecords,
  readAutoBackupState,
  type AutoBackupState,
  type AutoBackupTarget,
  type ExportFile,
  type Timestamp,
} from '../logic'
import type { CheckpointDB } from './db'
import type { DraftStorage } from './drafts'
import type { Dropbox } from './dropbox'
import { exportAll } from './exportData'
import { watch } from './watch'

export interface AutoBackupStatus {
  connected: boolean
  /** Dropbox's approval page, while a connection is being made. */
  connectUrl: string | null
  lastBackupAt: Timestamp | null
  owedSince: Timestamp | null
  refused: boolean
  running: boolean
  /** Why the last try failed, ready to show. */
  problem: string | null
}

export type BackupResult = 'saved' | 'upToDate' | 'empty' | 'notConnected' | 'failed'

export interface AutoBackup {
  /** The same object until something changes. */
  get(): AutoBackupStatus
  /** Calls back after every change. Returns the function that stops it. */
  subscribe(listener: () => void): () => void
  startConnecting(): Promise<void>
  cancelConnecting(): void
  /** Connects with the code Dropbox showed, then backs up. Throws with a message to show. */
  finishConnecting(code: string): Promise<void>
  /** Forgets the connection on this device. Returns the function that puts it back. */
  disconnect(): () => void
  /** Backs up if anything changed, or in any case with `force`. Never throws: get() has the problem. */
  run(options?: { force?: boolean }): Promise<BackupResult>
  /** Backs up after every change, once things have been quiet for a moment. Returns the function that stops it. */
  watchJournal(): () => void
}

interface Options {
  db: CheckpointDB
  dropbox: Dropbox
  target: AutoBackupTarget
  appVersion: string
  now?: () => Timestamp
  getStorage?: () => DraftStorage
  /** How long to wait after a change, so a burst of saves is one upload. */
  quietMs?: number
}

const KEY = 'checkpoint.autoBackup'

export function createAutoBackup({
  db,
  dropbox,
  target,
  appVersion,
  now = () => new Date().toISOString(),
  getStorage = () => localStorage,
  quietMs = 5_000,
}: Options): AutoBackup {
  let state = load()
  let connectUrl: string | null = null
  let problem: string | null = null
  let current: Promise<BackupResult> | null = null
  let again: { force: boolean } | null = null
  const listeners = new Set<() => void>()
  let status = makeStatus()
  // iOS may have closed the app while I was fetching the code.
  if (state.verifier !== null) void showConnectUrl(state.verifier)

  function load(): AutoBackupState {
    try {
      return readAutoBackupState(getStorage().getItem(KEY))
    } catch {
      return readAutoBackupState(null) // storage is blocked
    }
  }

  /** False when the phone couldn't store it: then it only lasts until the app closes. */
  function update(changes: Partial<AutoBackupState>): boolean {
    state = { ...state, ...changes }
    let stored = true
    try {
      getStorage().setItem(KEY, JSON.stringify(state))
    } catch {
      stored = false
    }
    tell()
    return stored
  }

  function makeStatus(): AutoBackupStatus {
    const { refreshToken, lastBackupAt, owedSince, refused } = state
    return { connected: refreshToken !== null, connectUrl, lastBackupAt, owedSince, refused, running: current !== null, problem }
  }

  function tell() {
    status = makeStatus()
    for (const listener of listeners) listener()
  }

  async function showConnectUrl(verifier: string) {
    const url = await dropbox.connectUrl(verifier)
    if (state.verifier !== verifier) return // cancelled meanwhile
    connectUrl = url
    tell()
  }

  async function backUp(force: boolean): Promise<BackupResult> {
    const exportedAt = now()
    const file = await exportAll(db, { exportedAt, appVersion })
    // An empty journal is a new phone or one that iOS cleared. Nothing to save.
    if (hasNoRecords(file.tables)) return 'empty'
    const hash = await fingerprint(file)
    const changed = hash !== state.lastHash
    if (!changed && state.owedSince !== null) update({ owedSince: null })
    if (changed && state.owedSince === null) update({ owedSince: exportedAt })

    const { refreshToken, deviceId } = state
    if (refreshToken === null) return 'notConnected'
    if (!changed && !force) {
      problem = null
      return 'upToDate'
    }
    if (state.refused) return 'failed'
    try {
      await dropbox.upload(refreshToken, backupPath({ target, deviceId, at: exportedAt }), exportToJson(file))
    } catch (error) {
      if (state.refreshToken !== refreshToken) return 'notConnected'
      problem = (error as Error).message
      if ((error as { refused?: boolean }).refused === true) update({ refused: true })
      return 'failed'
    }
    // Disconnected or connected anew during the upload: this backup isn't in the new place.
    if (state.refreshToken !== refreshToken) return 'notConnected'
    problem = null
    update({ lastBackupAt: exportedAt, lastHash: hash, owedSince: null })
    return 'saved'
  }

  async function runUntilDone(force: boolean): Promise<BackupResult> {
    let result: BackupResult
    let next: { force: boolean } | null = { force }
    do {
      again = null
      try {
        result = await backUp(next.force)
      } catch (error) {
        problem = `Couldn't read the journal: ${(error as Error).message}`
        result = 'failed'
      }
      next = again
    } while (next !== null)
    // In the same step as the last look at `again`, so no request can fall in between.
    current = null
    tell()
    return result
  }

  function run({ force = false }: { force?: boolean } = {}): Promise<BackupResult> {
    if (current !== null) {
      // One at a time. The running one may have read the journal before the latest change, so it goes once more.
      again = { force: force || (again?.force ?? false) }
      return current
    }
    current = runUntilDone(force)
    tell()
    return current
  }

  return {
    get: () => status,
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    async startConnecting() {
      const verifier = dropbox.newVerifier()
      connectUrl = null
      update({ verifier })
      await showConnectUrl(verifier)
    },
    cancelConnecting() {
      connectUrl = null
      update({ verifier: null })
    },
    async finishConnecting(code) {
      const { verifier } = state
      if (verifier === null) throw new Error('Tap Connect Dropbox first.')
      const refreshToken = await dropbox.finishConnecting(code, verifier)
      if (state.verifier !== verifier) return // cancelled meanwhile
      const before = state
      const urlBefore = connectUrl
      connectUrl = null
      problem = null
      const deviceId = crypto.randomUUID().slice(0, 4)
      if (!update({ refreshToken, verifier: null, deviceId, lastHash: null, refused: false })) {
        state = before
        connectUrl = urlBefore
        tell()
        throw new Error("This phone's storage is full or blocked, so it can't keep the connection.")
      }
      void run()
    },
    disconnect() {
      const { refreshToken, refused } = state
      problem = null
      update({ refreshToken: null, refused: false })
      return () => {
        if (state.refreshToken === null) update({ refreshToken, refused })
      }
    },
    run,
    watchJournal() {
      let timer: ReturnType<typeof setTimeout> | undefined
      // Reading everything is what makes the live query notice every kind of change.
      const stop = watch(() => exportAll(db, { exportedAt: now(), appVersion })).subscribe(() => {
        clearTimeout(timer)
        timer = setTimeout(() => void run(), quietMs)
      })
      return () => {
        clearTimeout(timer)
        stop()
      }
    },
  }
}

/** The same for the same records, whenever the file was made. */
async function fingerprint({ schemaVersion, tables }: ExportFile): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify({ schemaVersion, tables }))
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
