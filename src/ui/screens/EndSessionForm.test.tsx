// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatTimeOfDay, type EndSessionReady } from '../../logic'
import { EndSessionForm } from './EndSessionForm'

afterEach(cleanup)

const ready: EndSessionReady = {
  kind: 'ready',
  game: { gameId: 'g1', title: 'Final Fantasy VII', coverArtUrl: null },
  sessionId: 's1',
  endsAt: '2026-12-20T21:42:00.000Z',
  sessionMinutes: 42.4,
  estimateMinutes: 1129,
  latestReadingMinutes: 1087,
  minutesSinceLatestReading: 42.4,
}
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

describe('EndSessionForm', () => {
  it('shows the game, the end time and length, and the prefilled clock', () => {
    render(<EndSessionForm prompt={ready} onEnd={() => {}} />)
    expect(screen.getByText('Final Fantasy VII')).toBeTruthy()
    expect(screen.getByText(`Ends at ${formatTimeOfDay(ready.endsAt)} · 42m session`)).toBeTruthy()
    expect((screen.getByRole('textbox', { name: 'Hours' }) as HTMLInputElement).value).toBe('18')
    expect(screen.getByText('Estimate 18:49: last clock time 18:07 + 42m of sessions since.')).toBeTruthy()
  })

  it('ends with the corrected clock, and not with an invalid one', () => {
    const onEnd = vi.fn()
    render(<EndSessionForm prompt={ready} onEnd={onEnd} />)
    const minutes = screen.getByRole('textbox', { name: 'Minutes' })
    fireEvent.change(minutes, { target: { value: '75' } })
    expect(button('End session').disabled).toBe(true)
    fireEvent.change(minutes, { target: { value: '55' } })
    fireEvent.click(button('End session'))
    expect(onEnd).toHaveBeenCalledWith(1135)
  })

  it('locks while saving and shows an error', () => {
    render(<EndSessionForm prompt={ready} onEnd={() => {}} busy error="Couldn't end: disk full" />)
    expect(button('Ending…').disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('disk full')
  })
})
