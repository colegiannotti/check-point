// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useMinuteNow } from './useMinuteNow'

const START = '2026-12-20T11:00:20.000Z'
beforeEach(() => void vi.useFakeTimers({ now: Date.parse('2026-12-20T11:05:00.000Z') }))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

test('updates exactly when another whole minute since the start is up, then every minute', () => {
  const { result } = renderHook(() => useMinuteNow(START))
  advance(19_999)
  expect(result.current).toBe('2026-12-20T11:05:00.000Z')
  advance(1)
  expect(result.current).toBe('2026-12-20T11:05:20.000Z')
  advance(60_000)
  expect(result.current).toBe('2026-12-20T11:06:20.000Z')
})

test('runs no timer with nothing to count', () => {
  renderHook(() => useMinuteNow(null))
  expect(vi.getTimerCount()).toBe(0)
})

test('with nothing to count, still moves on when the app comes back from the background', () => {
  const { result } = renderHook(() => useMinuteNow(null))
  advance(3 * 24 * 60 * 60_000)
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  expect(result.current).toBe('2026-12-23T11:05:00.000Z')
})
