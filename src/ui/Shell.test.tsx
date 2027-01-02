// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { pageScroller } from './pageScroller'
import { Shell } from './Shell'

afterEach(cleanup)

test('a bottom bar comes after the content', () => {
  const { container } = render(<Shell bottomBar={<button>Bar</button>}>Content</Shell>)
  const bar = container.querySelector('.shell-bottom')
  expect(bar?.textContent).toBe('Bar')
  expect(bar?.previousElementSibling?.querySelector('main')?.textContent).toBe('Content')
})

test('with a bottom bar, only the content between the title and the bar scrolls (P2.23)', () => {
  const { container } = render(<Shell tab="library" title="Library">Content</Shell>)
  const scroller = pageScroller()
  expect(scroller.textContent).toBe('Content')
  expect(scroller.contains(container.querySelector('.shell-bar'))).toBe(false)
  expect(scroller.contains(container.querySelector('.shell-bottom'))).toBe(false)
})

test('without one, the page itself scrolls', () => {
  render(<Shell title="Settings">Content</Shell>)
  expect(pageScroller().contains(document.body)).toBe(true)
})

test('a screen without a bottom bar gets no empty strip', () => {
  const { container } = render(<Shell title="Settings">Content</Shell>)
  expect(container.querySelector('.shell-bottom')).toBeNull()
})
