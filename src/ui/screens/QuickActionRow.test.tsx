// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QuickActions } from '../../logic'
import { QuickActionRow } from './QuickActionRow'

afterEach(cleanup)

const ready: QuickActions = { session: { kind: 'start', playthroughId: 'p' }, newEntry: { enabled: true } }
const empty: QuickActions = {
  session: { kind: 'unavailable', reason: 'noGame' },
  newEntry: { enabled: false, reason: 'noGame' },
}

describe('QuickActionRow', () => {
  it('shows Start session, New entry and Achievements in that order', () => {
    render(<QuickActionRow actions={ready} onSession={() => {}} />)
    const row = screen.getByRole('navigation', { name: 'Quick actions' })
    const names = Array.from(row.querySelectorAll('a, button')).map((el) => el.getAttribute('aria-label'))
    expect(names).toEqual(['Start session', 'New entry', 'Achievements'])
  })

  it('New entry and Achievements link to their screens', () => {
    render(<QuickActionRow actions={ready} onSession={() => {}} />)
    expect(screen.getByRole('link', { name: 'New entry' }).getAttribute('href')).toBe('#/entry')
    expect(screen.getByRole('link', { name: 'Achievements' }).getAttribute('href')).toBe('#/achievements')
  })

  it('the session button calls onSession and locks while busy', () => {
    const onSession = vi.fn()
    render(<QuickActionRow actions={ready} onSession={onSession} />)
    fireEvent.click(screen.getByRole('button', { name: 'Start session' }))
    expect(onSession).toHaveBeenCalledTimes(1)
    cleanup()
    render(<QuickActionRow actions={ready} onSession={onSession} busy />)
    expect((screen.getByRole('button', { name: 'Start session' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('shows End session while a session is open', () => {
    render(<QuickActionRow actions={{ ...ready, session: { kind: 'end', sessionId: 's' } }} onSession={() => {}} />)
    expect(screen.getByRole('button', { name: 'End session' })).toBeTruthy()
  })

  it('with no current game, greys Start session and New entry and says why; Achievements still links', () => {
    const onSession = vi.fn()
    render(<QuickActionRow actions={empty} onSession={onSession} />)
    const start = screen.getByRole('button', { name: 'Start session' }) as HTMLButtonElement
    const entry = screen.getByRole('button', { name: 'New entry' }) as HTMLButtonElement
    expect(start.disabled).toBe(true)
    expect(entry.disabled).toBe(true)
    expect(screen.queryByRole('link', { name: 'New entry' })).toBeNull()
    expect(screen.getAllByText('Pick a game first')).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Achievements' })).toBeTruthy()
  })

  it('explains a missing playthrough', () => {
    render(
      <QuickActionRow
        actions={{ ...ready, session: { kind: 'unavailable', reason: 'noPlaythrough' } }}
        onSession={() => {}}
      />,
    )
    expect((screen.getByRole('button', { name: 'Start session' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('No open playthrough')).toBeTruthy()
  })

  it('shows a save error', () => {
    render(<QuickActionRow actions={ready} onSession={() => {}} error="Couldn't start the session: boom" />)
    expect(screen.getByRole('alert').textContent).toBe("Couldn't start the session: boom")
  })
})

describe('holding Start or End session (quick start, quick end)', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  const setup = (actions = ready) => {
    const onSession = vi.fn()
    const onQuickStart = vi.fn()
    const onQuickEnd = vi.fn()
    render(<QuickActionRow actions={actions} onSession={onSession} onQuickStart={onQuickStart} onQuickEnd={onQuickEnd} />)
    return { button: screen.getAllByRole('button')[0], onSession, onQuickStart, onQuickEnd }
  }
  const down = (el: HTMLElement) => fireEvent.pointerDown(el, { clientX: 50, clientY: 50 })

  it('fires once at half a second, and letting go does not also count as a tap', () => {
    const { button, onSession, onQuickStart } = setup()
    down(button)
    vi.advanceTimersByTime(499)
    expect(onQuickStart).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onQuickStart).toHaveBeenCalledTimes(1)
    fireEvent.pointerUp(button)
    fireEvent.click(button)
    expect(onSession).not.toHaveBeenCalled()
    // The next normal tap works again.
    down(button)
    fireEvent.pointerUp(button)
    fireEvent.click(button)
    expect(onSession).toHaveBeenCalledTimes(1)
  })

  it('a short tap is a normal tap', () => {
    const { button, onSession, onQuickStart } = setup()
    down(button)
    vi.advanceTimersByTime(200)
    fireEvent.pointerUp(button)
    fireEvent.click(button)
    vi.advanceTimersByTime(1000)
    expect(onSession).toHaveBeenCalledTimes(1)
    expect(onQuickStart).not.toHaveBeenCalled()
  })

  it('sliding away or a scroll taking over cancels it; a small wobble does not', () => {
    const { button, onQuickStart } = setup()
    down(button)
    fireEvent.pointerMove(button, { clientX: 50, clientY: 80 })
    vi.advanceTimersByTime(1000)
    down(button)
    fireEvent.pointerCancel(button)
    vi.advanceTimersByTime(1000)
    expect(onQuickStart).not.toHaveBeenCalled()
    down(button)
    fireEvent.pointerMove(button, { clientX: 53, clientY: 52 })
    vi.advanceTimersByTime(500)
    expect(onQuickStart).toHaveBeenCalledTimes(1)
  })

  it('holding End quick-ends, and each state shows its own hint', () => {
    setup()
    expect(screen.getByText('Hold to quick start')).toBeTruthy()
    cleanup()
    const { button, onQuickStart, onQuickEnd } = setup({ ...ready, session: { kind: 'end', sessionId: 's' } })
    expect(screen.queryByText('Hold to quick start')).toBeNull()
    expect(screen.getByText('Hold to quick end')).toBeTruthy()
    down(button)
    vi.advanceTimersByTime(1000)
    expect(onQuickEnd).toHaveBeenCalledTimes(1)
    expect(onQuickStart).not.toHaveBeenCalled()
  })
})
