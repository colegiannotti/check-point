import { describe, expect, it } from 'vitest'
import { shouldSeedSampleData } from './sampleDataPolicy'

describe('shouldSeedSampleData', () => {
  it('seeds in the dev server', () => {
    expect(shouldSeedSampleData({ dev: true })).toBe(true)
  })

  it('seeds a Cloudflare build of a PR branch (preview)', () => {
    expect(shouldSeedSampleData({ dev: false, branch: 'claude/project-thread-abc' })).toBe(true)
  })

  it('never seeds a build of main (the real app)', () => {
    expect(shouldSeedSampleData({ dev: false, branch: 'main' })).toBe(false)
  })

  it('does not seed a local production build (no branch known)', () => {
    expect(shouldSeedSampleData({ dev: false })).toBe(false)
    expect(shouldSeedSampleData({ dev: false, branch: '' })).toBe(false)
    expect(shouldSeedSampleData({ dev: false, branch: '   ' })).toBe(false)
  })
})
