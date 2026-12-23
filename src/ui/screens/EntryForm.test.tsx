// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EntryScreenGame } from '../../logic'
import { EntryForm } from './EntryForm'

afterEach(cleanup)

const ff7: EntryScreenGame = { gameId: 'g1', title: 'Final Fantasy VII', coverArtUrl: null }
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
const box = () => screen.getByRole('textbox', { name: 'Entry text' }) as HTMLTextAreaElement
const type = (text: string) => fireEvent.change(box(), { target: { value: text } })

type FormProps = Parameters<typeof EntryForm>[0]
/** The form with its text and type kept outside it, as the draft store does. */
function Harness(props: Partial<FormProps>) {
  const [value, setValue] = useState<FormProps['value']>({ text: '', type: null })
  return <EntryForm game={ff7} value={value} onChange={setValue} onClear={() => {}} onSave={() => {}} {...props} />
}

describe('EntryForm', () => {
  it('names the game it writes about', () => {
    render(<Harness />)
    expect(screen.getByText('Writing about')).toBeTruthy()
    expect(screen.getByText('Final Fantasy VII')).toBeTruthy()
  })

  it('has no mic button (dictation is the keyboard key)', () => {
    render(<Harness />)
    expect(screen.queryByRole('button', { name: /mic|dictat|voice/i })).toBeNull()
  })

  it('Save and Clear are in the text box, and off until there is something to save or clear', () => {
    render(<Harness />)
    for (const name of ['Save', 'Clear']) expect(button(name).closest('.entry-box')?.contains(box())).toBe(true)
    expect([button('Save').disabled, button('Clear').disabled]).toEqual([true, true])
    type('   ')
    expect([button('Save').disabled, button('Clear').disabled]).toEqual([true, false])
    type('Beat the Scorpion')
    expect([button('Save').disabled, button('Clear').disabled]).toEqual([false, false])
  })

  it('saves the text with no type by default, once, however often Save is tapped', async () => {
    const onSave = vi.fn()
    render(<Harness onSave={onSave} />)
    type('Beat the Scorpion')
    fireEvent.click(button('Save'))
    fireEvent.click(button('Save'))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('Beat the Scorpion', null))
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('Save ends dictation and still takes the last words', async () => {
    const onSave = vi.fn()
    render(<Harness onSave={onSave} />)
    type('Beat the')
    box().focus()
    fireEvent.click(button('Save'))
    expect(document.activeElement).not.toBe(box())
    type('Beat the Scorpion') // arrives after the tap
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('Beat the Scorpion', null))
  })

  it('leaving right after tapping Save saves nothing (the draft is still there)', async () => {
    const onSave = vi.fn()
    const { unmount } = render(<Harness onSave={onSave} />)
    type('Beat the Scorpion')
    fireEvent.click(button('Save'))
    unmount()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('chips pick one type, and tapping the picked one clears it', async () => {
    const onSave = vi.fn()
    render(<Harness onSave={onSave} />)
    fireEvent.click(button('Plan note'))
    expect(button('Plan note').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(button('Next-session note'))
    expect(button('Plan note').getAttribute('aria-pressed')).toBe('false')
    type('Grab the Elixir')
    fireEvent.click(button('Save'))
    await waitFor(() => expect(onSave).toHaveBeenLastCalledWith('Grab the Elixir', 'nextSessionNote'))
    fireEvent.click(button('Next-session note'))
    expect(button('Next-session note').getAttribute('aria-pressed')).toBe('false')
  })

  it('locks the box and its buttons while busy, and shows an error', () => {
    const onChange = vi.fn()
    render(<Harness value={{ text: 'x', type: null }} onChange={onChange} busy error="Couldn't save: disk full" />)
    expect([button('Saving…').disabled, button('Clear').disabled, box().readOnly]).toEqual([true, true, true])
    type('late words') // must not bring the draft back
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('disk full')
  })
})
