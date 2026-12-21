// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SAVE_TOAST_MS } from '../logic'
import { ToastProvider } from './toast'
import { useToast, type ToastInput } from './useToast'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function Trigger({ toast }: { toast: ToastInput }) {
  const show = useToast()
  return (
    <button type="button" onClick={() => show(toast)}>
      show
    </button>
  )
}

function renderWith(toast: ToastInput) {
  render(
    <ToastProvider>
      <Trigger toast={toast} />
    </ToastProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'show' }))
}

describe('ToastProvider', () => {
  it('shows the message with its action', () => {
    renderWith({ message: 'Saved to FF7', actionLabel: 'Undo', onAction: () => {} })
    expect(screen.getByRole('status').textContent).toContain('Saved to FF7')
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy()
  })

  it('tapping the action runs it once and closes the toast', () => {
    const onAction = vi.fn()
    renderWith({ message: 'Saved to FF7', actionLabel: 'Undo', onAction })
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('goes away after SAVE_TOAST_MS, not before', () => {
    renderWith({ message: 'Saved to FF7' })
    act(() => vi.advanceTimersByTime(SAVE_TOAST_MS - 1))
    expect(screen.getByRole('status').textContent).toContain('Saved to FF7')
    act(() => vi.advanceTimersByTime(1))
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('a new toast replaces the old one and restarts the clock', () => {
    function Two() {
      const show = useToast()
      return (
        <>
          <button type="button" onClick={() => show({ message: 'first' })}>
            a
          </button>
          <button type="button" onClick={() => show({ message: 'second' })}>
            b
          </button>
        </>
      )
    }
    render(
      <ToastProvider>
        <Two />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'a' }))
    act(() => vi.advanceTimersByTime(SAVE_TOAST_MS - 1000))
    fireEvent.click(screen.getByRole('button', { name: 'b' }))
    expect(screen.getByRole('status').textContent).toBe('second')
    act(() => vi.advanceTimersByTime(SAVE_TOAST_MS - 1))
    expect(screen.getByRole('status').textContent).toBe('second')
    act(() => vi.advanceTimersByTime(1))
    expect(screen.getByRole('status').textContent).toBe('')
  })
})
