// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EntryScreenGame } from '../../logic'
import { EntryForm } from './EntryForm'

afterEach(cleanup)

const ff7: EntryScreenGame = { gameId: 'g1', title: 'Final Fantasy VII', coverArtUrl: null }
const saveButton = () => screen.getByRole('button', { name: 'Save entry' }) as HTMLButtonElement
const type = (text: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Entry text' }), { target: { value: text } })

describe('EntryForm', () => {
  it('names the game it writes about', () => {
    render(<EntryForm game={ff7} onSave={() => {}} />)
    expect(screen.getByText('Writing about')).toBeTruthy()
    expect(screen.getByText('Final Fantasy VII')).toBeTruthy()
  })

  it('has no mic button (dictation is the keyboard key)', () => {
    render(<EntryForm game={ff7} onSave={() => {}} />)
    expect(screen.queryByRole('button', { name: /mic|dictat|voice/i })).toBeNull()
  })

  it('Save is off until the text has a visible character', () => {
    render(<EntryForm game={ff7} onSave={() => {}} />)
    expect(saveButton().disabled).toBe(true)
    type('   ')
    expect(saveButton().disabled).toBe(true)
    type('Beat the Scorpion')
    expect(saveButton().disabled).toBe(false)
  })

  it('saves the text with no type by default', () => {
    const onSave = vi.fn()
    render(<EntryForm game={ff7} onSave={onSave} />)
    type('Beat the Scorpion')
    fireEvent.click(saveButton())
    expect(onSave).toHaveBeenCalledWith('Beat the Scorpion', null)
  })

  it('chips pick one type, and tapping the picked one clears it', () => {
    const onSave = vi.fn()
    render(<EntryForm game={ff7} onSave={onSave} />)
    const chip = (name: string) => screen.getByRole('button', { name })
    fireEvent.click(chip('Plan note'))
    expect(chip('Plan note').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(chip('Next-session note'))
    expect(chip('Plan note').getAttribute('aria-pressed')).toBe('false')
    expect(chip('Next-session note').getAttribute('aria-pressed')).toBe('true')
    type('Grab the Elixir')
    fireEvent.click(saveButton())
    expect(onSave).toHaveBeenLastCalledWith('Grab the Elixir', 'nextSessionNote')
    fireEvent.click(chip('Next-session note'))
    expect(chip('Next-session note').getAttribute('aria-pressed')).toBe('false')
  })

  it('locks Save while busy and shows an error', () => {
    const onSave = vi.fn()
    render(<EntryForm game={ff7} onSave={onSave} busy error="Couldn't save: disk full" />)
    type('x')
    const button = screen.getByRole('button', { name: 'Saving…' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('disk full')
  })
})
