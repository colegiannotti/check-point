// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Shell } from './Shell'

afterEach(cleanup)

test('a bottom bar comes after the content', () => {
  const { container } = render(<Shell bottomBar={<button>Bar</button>}>Content</Shell>)
  const bar = container.querySelector('.shell-bottom')
  expect(bar?.textContent).toBe('Bar')
  expect(bar?.previousElementSibling?.tagName).toBe('MAIN')
})

test('a screen without a bottom bar gets no empty strip', () => {
  const { container } = render(<Shell title="Settings">Content</Shell>)
  expect(container.querySelector('.shell-bottom')).toBeNull()
})
