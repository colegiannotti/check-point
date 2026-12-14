import { describe, expect, it } from 'vitest'

// Deliberately failing test to prove CI turns red (PLAN P0.4). Reverted in the next commit.
describe('CI red check', () => {
  it('fails on purpose', () => {
    expect(1 + 1).toBe(3)
  })
})
