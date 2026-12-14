// Proves the test wiring works end to end (Vitest finds *.test.ts files,
// compiles TypeScript, and reports results). Real tests arrive in Phase 1.
import { describe, expect, it } from 'vitest'

describe('test setup', () => {
  it('runs a TypeScript test', () => {
    expect(1 + 1).toBe(2)
  })
})
