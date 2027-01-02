import { expect, test } from 'vitest'
import shellCss from './Shell.css?raw'

// No test browser here bounces like the iPhone does, so this only keeps the rules from getting lost.
test('with a bottom bar, the content can always bounce and the page never does (P2.23)', () => {
  expect(shellCss).toMatch(/html:has\(\.shell-with-bar\) \{[^}]*overscroll-behavior-y: none;/)
  expect(shellCss).toMatch(/\.shell-scroll \{[^}]*overscroll-behavior-y: contain;/)
  expect(shellCss).toMatch(/\.shell-scroll > \.shell-main \{[^}]*min-height: calc\(100% \+ 1px\);/)
})
