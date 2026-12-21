// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StartSessionReady } from '../../logic'
import { StartSessionForm } from './StartSessionForm'

afterEach(cleanup)

const ready: StartSessionReady = {
  kind: 'ready',
  game: { gameId: 'g1', title: 'Final Fantasy VII', coverArtUrl: null },
  playthroughId: 'p1',
  estimateMinutes: 1129,
  latestReadingMinutes: 1122,
  minutesSinceLatestReading: 7,
}
const box = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } })
const setup = (prompt = ready) => {
  const onStart = vi.fn()
  render(<StartSessionForm prompt={prompt} onStart={onStart} />)
  return onStart
}

describe('StartSessionForm', () => {
  it('shows the game and the estimate, and says where it comes from', () => {
    setup()
    expect(screen.getByText('Final Fantasy VII')).toBeTruthy()
    expect([box('Hours').value, box('Minutes').value]).toEqual(['18', '49'])
    expect(screen.getByText('Estimated')).toBeTruthy()
    expect(screen.getByText('Estimate 18:49: last reading 18:42 + 7m of sessions since.')).toBeTruthy()
  })

  it('accepting the estimate starts with it', () => {
    const onStart = setup()
    fireEvent.click(button('Start session'))
    expect(onStart).toHaveBeenCalledWith(1129)
  })

  it('typed and stepped changes are what gets saved, and it stops saying Estimated', () => {
    const onStart = setup()
    type('Hours', '19')
    type('Minutes', '59')
    fireEvent.click(button('One minute more'))
    expect([box('Hours').value, box('Minutes').value]).toEqual(['20', '00'])
    expect(screen.queryByText('Estimated')).toBeNull()
    expect(screen.getByText(/^Estimate 18:49:/)).toBeTruthy() // still true after an edit
    fireEvent.click(button('Start session'))
    expect(onStart).toHaveBeenCalledWith(1200)
  })

  it('skip starts with no reading, even when the boxes are invalid', () => {
    const onStart = setup()
    type('Minutes', '75')
    expect(button('Start session').disabled).toBe(true)
    expect(screen.getByText('Minutes go from 0 to 59.')).toBeTruthy()
    fireEvent.click(button('Skip the reading and start'))
    expect(onStart).toHaveBeenCalledWith(null)
  })

  it('notes a clock below the last reading but still allows it', () => {
    setup()
    type('Hours', '17')
    expect(screen.getByText(/Lower than your last reading/)).toBeTruthy()
    expect(button('Start session').disabled).toBe(false)
  })

  it('locks both start buttons while saving and shows an error', () => {
    render(<StartSessionForm prompt={ready} onStart={() => {}} busy error="Couldn't start: disk full" />)
    expect(button('Starting…').disabled).toBe(true)
    expect(button('Skip the reading and start').disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('disk full')
  })
})
