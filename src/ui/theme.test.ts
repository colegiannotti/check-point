import { describe, expect, it } from 'vitest'
import { forbiddenThemeColors } from '../logic'
import themeCss from './theme.css?raw'

describe('theme.css', () => {
  it('uses red, orange and yellow only in the --error variables (SPEC, Visual style)', () => {
    expect(forbiddenThemeColors(themeCss)).toEqual([])
  })

  it('defines the variables screens rely on', () => {
    for (const name of ['--bg', '--surface', '--text', '--text-muted', '--primary', '--accent', '--error', '--space-4', '--text-base']) {
      expect(themeCss).toContain(`${name}:`)
    }
  })

  // No test browser here bounces like the iPhone does, so this only keeps the rule from getting lost.
  it('turns off the iPhone page bounce, which carried the bottom bar along (P2.23)', () => {
    expect(themeCss).toMatch(/(^|\n)html \{[^}]*overscroll-behavior-y: none;/)
  })
})
