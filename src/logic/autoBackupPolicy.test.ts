import { describe, expect, it } from 'vitest'
import { autoBackupTarget } from './autoBackupPolicy'

describe('autoBackupTarget', () => {
  it('backs up the real app as live', () => {
    expect(autoBackupTarget({ on: true, dev: false, branch: 'main' })).toBe('live')
  })

  it('keeps every other build away from the real backups', () => {
    expect(autoBackupTarget({ on: true, dev: false, branch: 'claude/some-pr' })).toBe('preview')
    expect(autoBackupTarget({ on: true, dev: true, branch: undefined })).toBe('preview')
    expect(autoBackupTarget({ on: true, dev: true, branch: 'main' })).toBe('preview')
    expect(autoBackupTarget({ on: true, dev: false, branch: undefined })).toBe('preview')
  })

  it('is nowhere once switched off', () => {
    expect(autoBackupTarget({ on: false, dev: false, branch: 'main' })).toBeNull()
    expect(autoBackupTarget({ on: false, dev: true, branch: undefined })).toBeNull()
  })
})
