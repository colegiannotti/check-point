// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { getAppData } from '../../data'
import App from '../App'

// Notes that aren't saved yet, through the whole app (P2.15).

const { repos, drafts } = getAppData()
const MINUTE = 60_000
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString()

async function addGame(title: string) {
  const game = await repos.games.create({
    title, coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
    completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
  })
  await repos.games.startPlaying(game.id)
  return game
}
async function addSession(startedMinutesAgo: number, endedMinutesAgo: number | null) {
  const [playthrough] = await repos.playthroughs.list()
  return repos.sessions.create({
    playthroughId: playthrough.id, startedAt: ago(startedMinutesAgo),
    endedAt: endedMinutesAgo === null ? null : ago(endedMinutesAgo), endState: 'known', stillPlayingAt: null,
  })
}

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  drafts.setNew(null)
  window.location.hash = '#/'
})
afterEach(cleanup)

const box = async () => (await screen.findByRole('textbox', { name: 'Entry text' })) as HTMLTextAreaElement
const type = async (text: string) => fireEvent.change(await box(), { target: { value: text } })
const tap = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }))
const go = (hash: string) => void (window.location.hash = hash)
const back = () => fireEvent.click(screen.getByRole('button', { name: 'Back' }))
const entries = () => repos.logEntries.list()

test('Back keeps the text: Home shows the note is waiting, and tapping it opens it again', async () => {
  await addGame('Final Fantasy VII')
  render(<App />)
  expect(screen.queryByText(/Unsaved note/)).toBeNull()
  go('#/entry')
  await type('Beat the Scorp')
  back()
  const line = await screen.findByRole('link', { name: /Unsaved note/ })
  expect(line.textContent).toContain('Final Fantasy VII')
  expect(line.textContent).toContain('Beat the Scorp')
  expect(await entries()).toEqual([])
  fireEvent.click(line)
  expect((await box()).value).toBe('Beat the Scorp')
})

test('a note finished later goes to the game and the session it was started in', async () => {
  const ff7 = await addGame('Final Fantasy VII')
  const session = await addSession(90, 30)
  const startedAt = ago(60)
  drafts.setNew({ gameId: ff7.id, text: 'From last night', type: 'thought', startedAt })
  await addGame('Nine Sols') // now the current game
  go('#/entry')
  render(<App />)
  expect(await screen.findByText('Final Fantasy VII')).toBeTruthy()
  await tap('Save')
  await screen.findByText('Saved to Final Fantasy VII')
  expect(await entries()).toMatchObject([
    { gameId: ff7.id, sessionId: session.id, loggedAt: startedAt, text: 'From last night', type: 'thought' },
  ])
  expect(drafts.getNew()).toBeNull()
})

test('Undo after saving takes the entry away and reopens the note with its text', async () => {
  await addGame('Final Fantasy VII')
  go('#/entry')
  render(<App />)
  await type('Beat the Scorpion')
  const startedAt = drafts.getNew()!.startedAt
  await tap('Save')
  await tap('Undo')
  expect((await box()).value).toBe('Beat the Scorpion')
  expect(drafts.getNew()?.startedAt).toBe(startedAt)
  expect(await entries()).toEqual([])
})

test('Undo after saving leaves a newer note alone, and the old one can be put back', async () => {
  await addGame('Final Fantasy VII')
  go('#/entry')
  render(<App />)
  await type('First note')
  await tap('Save')
  await screen.findByRole('button', { name: 'Undo' })
  go('#/entry')
  await type('Second note')
  await tap('Undo')
  await screen.findByText('Entry deleted')
  expect((await box()).value).toBe('Second note')
  await tap('Undo')
  await waitFor(async () => expect(await entries()).toMatchObject([{ text: 'First note' }]))
})

test('Clear empties the box, and Undo brings the text back unless something new was typed', async () => {
  await addGame('Final Fantasy VII')
  go('#/entry')
  render(<App />)
  await type('Wrong words')
  await tap('Clear')
  await screen.findByText('Note cleared')
  expect((await box()).value).toBe('')
  await tap('Undo')
  expect((await box()).value).toBe('Wrong words')

  await tap('Clear')
  await screen.findByText('Note cleared')
  await type('New words')
  await tap('Undo')
  expect((await box()).value).toBe('New words')
})

test('an unfinished edit comes back over the saved entry, which stays as it was until Save', async () => {
  const game = await addGame('Final Fantasy VII')
  const entry = await repos.logEntries.add({ text: 'Beat the Scorpion', gameId: game.id })
  go(`#/entry/${entry.id}`)
  render(<App />)
  await type('Beat the Guard Sc')
  expect(screen.queryByRole('button', { name: 'Use saved version' })).toBeNull()
  back()
  expect(await screen.findByText('Beat the Scorpion')).toBeTruthy()
  go(`#/entry/${entry.id}`)
  expect((await box()).value).toBe('Beat the Guard Sc')

  await tap('Use saved version')
  await screen.findByText('Changes dropped')
  expect((await box()).value).toBe('Beat the Scorpion')
  await tap('Undo')
  expect((await box()).value).toBe('Beat the Guard Sc')

  await type('Beat the Guard Scorpion')
  await tap('Save')
  await screen.findByText('Changes saved')
  expect(await entries()).toMatchObject([{ text: 'Beat the Guard Scorpion' }])
  expect(drafts.getEdit(entry.id)).toBeNull()
})

test('deleting an entry and undoing it keeps its unfinished edit', async () => {
  const game = await addGame('Final Fantasy VII')
  const entry = await repos.logEntries.add({ text: 'Saved text', gameId: game.id })
  go(`#/entry/${entry.id}`)
  render(<App />)
  await type('Unfinished')
  await tap('Delete entry')
  await screen.findByText('Entry deleted')
  expect(drafts.getEdit(entry.id)).toBeNull()
  await tap('Undo')
  await waitFor(() => expect(drafts.getEdit(entry.id)?.text).toBe('Unfinished'))
})

test('"Are you still playing?" waits until I leave the note', async () => {
  await addGame('Final Fantasy VII')
  await addSession(241, null)
  go('#/entry')
  render(<App />)
  await type('Half a no')
  await new Promise((resolve) => setTimeout(resolve, 100))
  expect(screen.queryByRole('dialog')).toBeNull()
  back()
  expect((await screen.findByRole('dialog')).textContent).toContain('Are you still playing?')
})

test('an old session still closes while I write; the question about it comes after', async () => {
  await addGame('Final Fantasy VII')
  const session = await addSession(300, null)
  go('#/entry')
  render(<App />)
  await waitFor(async () => expect((await repos.sessions.get(session.id))?.endState).toBe('unchecked'))
  await box()
  expect(screen.queryByRole('dialog')).toBeNull()
  back()
  expect(await screen.findByRole('dialog', { name: 'How long did you play?' })).toBeTruthy()
})
