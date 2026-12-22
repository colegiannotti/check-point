// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { ToastProvider } from '../toast'
import { HomeScreen } from './HomeScreen'

afterEach(cleanup)

test('the quick actions sit in the bottom bar, outside the scrolling content', async () => {
  render(
    <ToastProvider>
      <HomeScreen />
    </ToastProvider>,
  )
  const row = await screen.findByRole('navigation', { name: 'Quick actions' })
  expect(row.closest('.shell-bottom')).not.toBeNull()
  expect(screen.getByRole('main').contains(row)).toBe(false)
})
