// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { getAppData } from '../../data'
import App from '../App'

const { repos } = getAppData()

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  const game = await repos.games.create({
    title: 'Final Fantasy VII', coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
    completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null,
  })
  await repos.games.startPlaying(game.id)
  const [playthrough] = await repos.playthroughs.list()
  await repos.clockReadings.create({
    playthroughId: playthrough.id, sessionId: null, inGameMinutes: 1129, takenAt: new Date().toISOString(), source: 'manual',
  })
  window.location.hash = '#/'
})
afterEach(cleanup)

const startReadings = async () => (await repos.clockReadings.list()).filter((r) => r.source === 'sessionStart')

/** Home → Start session → the prompt. Nothing may be saved yet. */
async function openPrompt() {
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Start session' }))
  const hours = (await screen.findByRole('textbox', { name: 'Hours' })) as HTMLInputElement
  expect(hours.value).toBe('18')
  expect(await repos.sessions.list()).toHaveLength(0)
}

test('Start on Home opens the prompt; starting saves the session and reading, then Home offers End', async () => {
  await openPrompt()
  fireEvent.click(screen.getByRole('button', { name: 'Start session' }))
  await screen.findByRole('button', { name: 'End session' })
  const [session] = await repos.sessions.list()
  expect(await startReadings()).toMatchObject([{ inGameMinutes: 1129, sessionId: session.id, takenAt: session.startedAt }])
})

test('holding Start on Home starts right away with no reading, and Undo removes the session', async () => {
  render(<App />)
  const button = await screen.findByRole('button', { name: 'Start session' })
  fireEvent.pointerDown(button)
  await screen.findByRole('button', { name: 'End session' })
  // Letting go lands on what is now the End button; it must not end the session.
  fireEvent.pointerUp(button)
  fireEvent.click(button)
  expect(await repos.sessions.list()).toMatchObject([{ endedAt: null }])
  expect(await startReadings()).toHaveLength(0)
  expect(window.location.hash).toBe('#/')

  expect(screen.getByText('Session started')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await screen.findByRole('button', { name: 'Start session' })
  expect(await repos.sessions.list()).toHaveLength(0)
})

test('opened while a session runs, it says so instead of starting another', async () => {
  const [playthrough] = await repos.playthroughs.list()
  await repos.sessions.start(playthrough.id)
  window.location.hash = '#/start-session'
  render(<App />)
  await waitFor(() => expect(screen.getByText(/already running/)).toBeTruthy())
  expect(screen.queryByRole('button', { name: 'Start session' })).toBeNull()
})
