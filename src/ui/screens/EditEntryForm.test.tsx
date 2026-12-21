// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LogEntry, Session } from '../../logic'
import { EditEntryForm } from './EditEntryForm'

afterEach(cleanup)

const T = '2026-12-10T20:00:00.000Z'
const base = { createdAt: T, updatedAt: T, deletedAt: null }
const session = (id: string, startedAt: string): Session => ({
  ...base,
  id,
  playthroughId: 'p',
  startedAt,
  endedAt: startedAt,
  autoClosed: false,
  stillPlayingAt: null,
})
const entry: LogEntry = {
  ...base,
  id: 'e',
  gameId: 'g',
  playthroughId: 'p',
  sessionId: 's1',
  loggedAt: T,
  text: 'Beat the Scorpion',
  type: 'thought',
}

function setup(extra: Partial<Parameters<typeof EditEntryForm>[0]> = {}) {
  const onSave = vi.fn()
  const onDelete = vi.fn()
  render(
    <EditEntryForm
      game={{ gameId: 'g', title: 'Final Fantasy VII', coverArtUrl: null }}
      entry={entry}
      sessions={[session('s2', '2026-12-11T20:00:00.000Z'), session('s1', T)]}
      now={T}
      onSave={onSave}
      onDelete={onDelete}
      {...extra}
    />,
  )
  return { onSave, onDelete }
}

const text = () => screen.getByRole('textbox', { name: 'Entry text' }) as HTMLTextAreaElement
const picker = () => screen.getByRole('combobox', { name: 'Session' }) as HTMLSelectElement
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

describe('EditEntryForm', () => {
  it('opens filled in with the entry', () => {
    setup()
    expect(text().value).toBe('Beat the Scorpion')
    expect(button('Thought').getAttribute('aria-pressed')).toBe('true')
    expect(picker().value).toBe('s1')
    expect(picker().options).toHaveLength(3)
    expect(picker().options[0].text).toBe('No session')
  })

  it('shows "No session" when the entry points at a session that is gone', () => {
    setup({ sessions: [] })
    expect(picker().selectedOptions[0].text).toBe('No session')
  })

  it('Save is off until something changes, and off for blank text', () => {
    setup()
    expect(button('Save changes').disabled).toBe(true)
    fireEvent.change(text(), { target: { value: 'Aim for the tail' } })
    expect(button('Save changes').disabled).toBe(false)
    fireEvent.change(text(), { target: { value: '  ' } })
    expect(button('Save changes').disabled).toBe(true)
  })

  it('saves only what changed', () => {
    const { onSave } = setup()
    fireEvent.click(button('Next-session note'))
    fireEvent.change(picker(), { target: { value: '' } })
    fireEvent.click(button('Save changes'))
    expect(onSave).toHaveBeenCalledWith({ type: 'nextSessionNote', sessionId: null })
  })

  it('Delete calls back without saving', () => {
    const { onSave, onDelete } = setup()
    fireEvent.click(button('Delete entry'))
    expect(onDelete).toHaveBeenCalledOnce()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('locks both buttons while busy and shows an error', () => {
    setup({ busy: true, error: "Couldn't save: disk full" })
    fireEvent.change(text(), { target: { value: 'x' } })
    expect(button('Save changes').disabled).toBe(true)
    expect(button('Delete entry').disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('disk full')
  })
})
