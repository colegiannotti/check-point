import { describe, expect, it } from 'vitest'
import { backupPath, backupWarning, NO_BACKUP_YET, readAutoBackupState } from './autoBackup'

const now = '2026-12-30T18:00:00.000Z'

describe('backupPath', () => {
  it('is one file per day, on my own calendar', () => {
    const at = '2026-12-31T02:30:00.000Z' // still the 30th in Kentucky
    const zone = 'America/Kentucky/Louisville'
    expect(backupPath({ target: 'live', deviceId: 'a1b2', at, timeZone: zone })).toBe('/checkpoint-2026-12-30-a1b2.json')
    expect(backupPath({ target: 'live', deviceId: 'a1b2', at, timeZone: 'UTC' })).toBe('/checkpoint-2026-12-31-a1b2.json')
  })

  it('has its own folder for previews', () => {
    expect(backupPath({ target: 'preview', deviceId: 'a1b2', at: now, timeZone: 'UTC' })).toBe(
      '/preview/checkpoint-2026-12-30-a1b2.json',
    )
  })
})

describe('backupWarning', () => {
  const owed = (owedSince: string | null) => ({ owedSince, refused: false, lastBackupAt: '2026-12-26T18:00:00.000Z' })

  it('says nothing while everything is backed up, or changes are under 3 days old', () => {
    expect(backupWarning(owed(null), now)).toBeNull()
    expect(backupWarning(owed('2026-12-27T18:00:01.000Z'), now)).toBeNull()
  })

  it('warns once changes have waited 3 days, with the age of the last backup', () => {
    expect(backupWarning(owed('2026-12-27T18:00:00.000Z'), now)).toBe('Last backup was 4 days ago')
  })

  it('says so when there has never been one', () => {
    expect(backupWarning({ ...owed('2026-12-20T18:00:00.000Z'), lastBackupAt: null }, now)).toBe(
      'Your journal has no backup',
    )
  })

  it('warns at once when Dropbox refused the connection, because waiting never fixes that', () => {
    expect(backupWarning({ ...owed(null), refused: true }, now)).toBe('Dropbox needs connecting again')
  })
})

describe('readAutoBackupState', () => {
  const stored = {
    refreshToken: 't', verifier: null, deviceId: 'a1b2', lastBackupAt: now, lastHash: 'h', owedSince: null, refused: false,
  }

  it('reads back what was stored', () => {
    expect(readAutoBackupState(JSON.stringify(stored))).toEqual(stored)
  })

  it('starts over when nothing usable is stored', () => {
    for (const raw of [null, '', 'nonsense', 'null', '[]', '3', JSON.stringify({ ...stored, refreshToken: 5 }), JSON.stringify({ ...stored, refused: 'no' })]) {
      expect(readAutoBackupState(raw)).toEqual(NO_BACKUP_YET)
    }
  })
})
