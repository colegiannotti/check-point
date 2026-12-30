// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { QuickActions } from '../../logic'
import { QuickActionRow } from './QuickActionRow'

afterEach(cleanup)

const ready: QuickActions = { session: { kind: 'start', playthroughId: 'p' }, newEntry: { enabled: true } }
const empty: QuickActions = {
  session: { kind: 'unavailable', reason: 'noGame', style: 'startEnd' },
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

  it('shows Checkpoint in its place for a game logged only when I stop, also when greyed out', () => {
    render(<QuickActionRow actions={{ ...ready, session: { kind: 'checkpoint', playthroughId: 'p' } }} onSession={() => {}} />)
    expect((screen.getByRole('button', { name: 'Checkpoint' }) as HTMLButtonElement).disabled).toBe(false)
    cleanup()
    render(<QuickActionRow actions={{ ...empty, session: { kind: 'unavailable', reason: 'noGame', style: 'onStop' } }} onSession={() => {}} />)
    expect((screen.getByRole('button', { name: 'Checkpoint' }) as HTMLButtonElement).disabled).toBe(true)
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
        actions={{ ...ready, session: { kind: 'unavailable', reason: 'noPlaythrough', style: 'startEnd' } }}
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
