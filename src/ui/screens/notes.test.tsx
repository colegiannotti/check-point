// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { getAppData } from '../../data'
import type { Id } from '../../logic'
import App from '../App'

// The next step on Home and the list of all notes, through the whole app (P2.18).

const { repos } = getAppData()
let gameId: Id

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  const game = await repos.games.create({
    title: 'Final Fantasy VII', coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
    completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
  })
  gameId = game.id
  await repos.games.startPlaying(gameId)
  window.location.hash = '#/'
})
afterEach(cleanup)

const add = (text: string, day: number, type: 'thought' | 'nextSessionNote' = 'thought') =>
  repos.logEntries.add({ text, type, gameId, startedAt: new Date(Date.UTC(2026, 0, day, 12)).toISOString() })

test('Done takes the next step off the top but keeps the note, and Undo puts it back', async () => {
  const step = await add('Mythril Mine', 2, 'nextSessionNote')
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Done' }))
  await waitFor(() => expect(screen.queryByText(/Where you left off/)).toBeNull())
  expect(await screen.findByRole('link', { name: /Mythril Mine/ })).toBeTruthy()
  expect((await repos.logEntries.get(step.id))?.doneAt).not.toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await screen.findByText(/Where you left off/)
  expect((await repos.logEntries.get(step.id))?.doneAt).toBeNull()
})

test("the list has every note of the game, newest first, each opening its edit screen", async () => {
  await add('First', 1)
  await add('Second', 2)
  const third = await add('Third', 3, 'nextSessionNote')
  window.location.hash = `#/notes/${gameId}`
  render(<App />)
  await screen.findByText('Final Fantasy VII')
  const links = screen.getAllByRole('link')
  expect(links.map((l) => /First|Second|Third/.exec(l.textContent ?? '')?.[0])).toEqual(['Third', 'Second', 'First'])
  expect(links[0].getAttribute('href')).toBe(`#/entry/${third.id}`)
  expect(links[0].textContent).toContain('Next-session note')
})

test('the list says so when there are no notes, or no such game', async () => {
  window.location.hash = `#/notes/${gameId}`
  const { unmount } = render(<App />)
  await screen.findByText('No notes yet.')
  unmount()
  window.location.hash = '#/notes/nope'
  render(<App />)
  await screen.findByText("This game was deleted or doesn't exist.")
})
