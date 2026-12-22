// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SampleVariant } from '../../data'
import { SampleDataPanel } from './SampleDataPanel'

afterEach(cleanup)

describe('SampleDataPanel', () => {
  it('has one button per variant, and each loads that variant', async () => {
    const reset = vi.fn(async (_variant: SampleVariant) => {})
    render(<SampleDataPanel reset={reset} />)
    // The buttons lock while a load runs, so wait for each to finish.
    for (const name of ['Full', 'No current game', 'Nothing queued', 'Session at 4 hours', 'Forgotten session']) {
      fireEvent.click(screen.getByRole('button', { name }))
      expect(await screen.findByText(`Loaded: ${name}`)).toBeTruthy()
    }
    expect(reset.mock.calls.map((c) => c[0])).toEqual(['full', 'noCurrentGame', 'nothingQueued', 'sessionAtMax', 'forgottenSession'])
  })

  it('shows the error if loading failed', async () => {
    render(<SampleDataPanel reset={async () => Promise.reject(new Error('boom'))} />)
    fireEvent.click(screen.getByRole('button', { name: 'Full' }))
    expect((await screen.findByRole('alert')).textContent).toContain('boom')
  })
})
