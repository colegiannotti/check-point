// Rules of the automatic backup (P2.21): what is remembered between launches,
// what the file is called, and when Home should say something.

import type { AutoBackupTarget } from './autoBackupPolicy'
import { daysAgo, formatAgo, localDay } from './dates'
import type { Timestamp } from './types'

/** Kept on this device, apart from the journal and never in an export file: the refresh token is a key to my Dropbox folder. */
export interface AutoBackupState {
  /** Lasting access to the app's own Dropbox folder. null = not connected. */
  refreshToken: string | null
  /** The secret half of a connection being made, while I'm off fetching the code. */
  verifier: string | null
  /** Made new at every connect, and part of the file name, so a phone that lost its journal can't replace older files. */
  deviceId: string
  lastBackupAt: Timestamp | null
  /** Fingerprint of what the last backup held. Same fingerprint = nothing to do. */
  lastHash: string | null
  /** Since when there have been changes without a backup. null = none. */
  owedSince: Timestamp | null
  /** Dropbox no longer accepts the connection. Trying again can't fix that, connecting again can. */
  refused: boolean
}

export const NO_BACKUP_YET: AutoBackupState = {
  refreshToken: null,
  verifier: null,
  deviceId: '',
  lastBackupAt: null,
  lastHash: null,
  owedSince: null,
  refused: false,
}

/** The stored state, or a fresh start when it's missing or unreadable. */
export function readAutoBackupState(raw: string | null): AutoBackupState {
  let stored: unknown
  try {
    stored = JSON.parse(raw ?? 'null')
  } catch {
    return NO_BACKUP_YET
  }
  if (typeof stored !== 'object' || stored === null) return NO_BACKUP_YET
  const s = stored as Record<keyof AutoBackupState, unknown>
  const textOrNull = (value: unknown) => value === null || typeof value === 'string'
  const valid =
    [s.refreshToken, s.verifier, s.lastBackupAt, s.lastHash, s.owedSince].every(textOrNull) &&
    typeof s.deviceId === 'string' &&
    typeof s.refused === 'boolean'
  return valid ? (stored as AutoBackupState) : NO_BACKUP_YET
}

export interface BackupPathInput {
  target: AutoBackupTarget
  deviceId: string
  at: Timestamp
  timeZone?: string
}

/** Where a backup goes, inside the app's own Dropbox folder. One file per day: a later one that day replaces it. */
export function backupPath({ target, deviceId, at, timeZone }: BackupPathInput): string {
  const folder = target === 'live' ? '' : '/preview'
  return `${folder}/checkpoint-${localDay(at, timeZone)}-${deviceId}.json`
}

/** Shorter gaps are normal: no internet for an evening, or a phone left alone. */
const WARN_AFTER_MS = 3 * 24 * 60 * 60_000

/** What Home says about the backup, or null when there's nothing I need to do. */
export function backupWarning(
  { owedSince, refused, lastBackupAt }: Pick<AutoBackupState, 'owedSince' | 'refused' | 'lastBackupAt'>,
  now: Timestamp,
): string | null {
  if (refused) return 'Dropbox needs connecting again'
  if (owedSince === null || Date.parse(now) - Date.parse(owedSince) < WARN_AFTER_MS) return null
  if (lastBackupAt === null) return 'Your journal has no backup'
  return `Last backup was ${formatAgo(daysAgo(lastBackupAt, now))}`
}
