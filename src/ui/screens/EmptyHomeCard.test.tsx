// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EmptyHomeCard } from './EmptyHomeCard'

afterEach(cleanup)

const upNext = { kind: 'upNext', gameId: 'g', title: "Baldur's Gate 3", coverArtUrl: null } as const

describe('EmptyHomeCard', () => {
  it('shows the up-next game with a letter tile and a Start playing button', () => {
    render(<EmptyHomeCard state={upNext} onStartPlaying={() => {}} />)
    expect(screen.getByText('Up next')).toBeTruthy()
    expect(screen.getByRole('heading', { name: "Baldur's Gate 3" })).toBeTruthy()
    expect(screen.getByText('B')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Start playing' })).toBeTruthy()
  })

  it('shows the cover art when there is one', () => {
    render(<EmptyHomeCard state={{ ...upNext, coverArtUrl: 'https://example.test/c.jpg' }} onStartPlaying={() => {}} />)
    expect(screen.getByRole('img', { name: "Baldur's Gate 3 cover art" }).getAttribute('src')).toBe(
      'https://example.test/c.jpg',
    )
  })

  it('Start playing passes the game id, and the button locks while it runs', () => {
    const onStartPlaying = vi.fn()
    render(<EmptyHomeCard state={upNext} onStartPlaying={onStartPlaying} busy />)
    const button = screen.getByRole('button', { name: 'Start playing' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    cleanup()
    render(<EmptyHomeCard state={upNext} onStartPlaying={onStartPlaying} />)
    fireEvent.click(screen.getByRole('button', { name: 'Start playing' }))
    expect(onStartPlaying).toHaveBeenCalledWith('g')
  })

  it('with an empty queue, offers Add a game linking to the Add Game screen', () => {
    render(<EmptyHomeCard state={{ kind: 'addGame' }} onStartPlaying={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Start playing' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Add a game' }).getAttribute('href')).toBe('#/add-game/up-next')
  })

  it('shows an error message when starting failed', () => {
    render(<EmptyHomeCard state={upNext} onStartPlaying={() => {}} error="Couldn't start: boom" />)
    expect(screen.getByRole('alert').textContent).toContain("Couldn't start: boom")
  })
})
