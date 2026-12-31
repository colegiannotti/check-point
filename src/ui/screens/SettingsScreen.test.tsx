// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportAll, getAppData, importJson } from '../../data'
import { exportToJson } from '../../logic'
import App from '../App'
import { saveFile } from '../saveFile'

vi.mock('../saveFile', () => ({ saveFile: vi.fn() }))
const save = vi.mocked(saveFile)

const { db, repos } = getAppData()
const titles = async () => (await repos.games.list()).map((g) => g.title).sort()
const exportText = async () =>
  exportToJson(await exportAll(db, { exportedAt: '2026-12-20T18:30:00.000Z', appVersion: '1' }))
const addGame = (title: string) =>
  repos.games.create({
    title, coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
    completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
  })
const wipe = async () => {
  for (const table of db.tables) await table.clear()
}
const pick = (text: string) =>
  fireEvent.change(screen.getByLabelText('Backup file'), { target: { files: [new File([text], 'backup.json')] } })
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 420)))
const popup = () => screen.findByRole('dialog', { name: 'Replace everything?' })
const button = (name: string) => screen.getByRole('button', { name })

let backup: string
beforeEach(async () => {
  save.mockReset().mockResolvedValue('saved')
  await wipe()
  await addGame('From the file')
  backup = await exportText()
  await wipe()
  window.location.hash = '#/settings'
})
afterEach(cleanup)

describe('session limit', () => {
  const picker = () => screen.findByRole('combobox', { name: /ask if I/i }) as Promise<HTMLSelectElement>

  it('shows the saved limit and saves a new one when picked', async () => {
    render(<App />)
    const select = await picker()
    expect(select.value).toBe('240')
    fireEvent.change(select, { target: { value: '120' } })
    await waitFor(async () => expect((await repos.settings.get()).sessionMaxMinutes).toBe(120))
    await waitFor(() => expect(select.value).toBe('120'))
  })

  it('says why a limit was refused, and keeps the old one', async () => {
    const game = await addGame('FF7')
    await repos.games.startPlaying(game.id)
    const [playthrough] = await repos.playthroughs.list()
    await repos.sessions.create({
      playthroughId: playthrough.id, startedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
      endedAt: null, endState: 'known', stillPlayingAt: null,
    })
    render(<App />)
    const select = await picker()
    fireEvent.change(select, { target: { value: '60' } })
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Your running session is already longer/)
    expect(select.value).toBe('240')
    expect((await repos.sessions.list())[0].endedAt).toBeNull()
  })
})

describe('export', () => {
  it('saves a file that imports again', async () => {
    await addGame('Mine')
    render(<App />)
    fireEvent.click(button('Export'))
    expect(await screen.findByText('Backup saved')).toBeTruthy()
    const [text, name] = save.mock.calls[0]
    expect(name).toMatch(/^checkpoint-.*\.json$/)
    await wipe()
    await importJson(db, text)
    expect(await titles()).toEqual(['Mine'])
  })

  it('says nothing was saved only when it failed, not when I closed the share sheet', async () => {
    save.mockResolvedValueOnce('cancelled').mockRejectedValueOnce(new Error('disk full'))
    render(<App />)
    fireEvent.click(button('Export'))
    await waitFor(() => expect((button('Export') as HTMLButtonElement).disabled).toBe(false))
    expect(screen.queryByText('Backup saved')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(button('Export'))
    expect((await screen.findByRole('alert')).textContent).toContain('disk full')
  })
})

describe('import', () => {
  it('compares the file with this phone, backs up, then replaces', async () => {
    await addGame('Mine')
    await addGame('Mine too')
    render(<App />)
    pick(backup)
    const dialog = await popup()
    expect(dialog.textContent).toContain('1 game, 0 sessions, 0 notes')
    expect(dialog.textContent).toContain('2 games, 0 sessions, 0 notes')
    expect(await titles()).toEqual(['Mine', 'Mine too'])

    await settle()
    fireEvent.click(button('Back up and replace'))
    await waitFor(async () => expect(await titles()).toEqual(['From the file']))
    expect(save.mock.calls[0][0]).toContain('Mine too')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Imported 1 game, 0 sessions, 0 notes')).toBeTruthy()
  })

  it('replaces nothing when I close the share sheet', async () => {
    await addGame('Mine')
    save.mockResolvedValue('cancelled')
    render(<App />)
    pick(backup)
    await popup()
    await settle()
    fireEvent.click(button('Back up and replace'))
    expect(await screen.findByText(/Nothing was replaced/)).toBeTruthy()
    expect(await titles()).toEqual(['Mine'])
    expect(screen.queryByRole('button', { name: 'Replace without a backup' })).toBeNull()
  })

  it('offers to go on without a backup only after the backup failed', async () => {
    await addGame('Mine')
    save.mockRejectedValue(new Error('no share sheet'))
    render(<App />)
    pick(backup)
    await popup()
    await settle()
    fireEvent.click(button('Back up and replace'))
    expect((await screen.findByRole('alert')).textContent).toContain('no share sheet')
    expect(await titles()).toEqual(['Mine'])
    await settle()
    fireEvent.click(button('Replace without a backup'))
    await waitFor(async () => expect(await titles()).toEqual(['From the file']))
  })

  it('Cancel leaves everything as it was', async () => {
    await addGame('Mine')
    render(<App />)
    pick(backup)
    await popup()
    await settle()
    fireEvent.click(button('Cancel'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await titles()).toEqual(['Mine'])
    expect(save).not.toHaveBeenCalled()
  })

  it('skips the backup on an empty phone', async () => {
    render(<App />)
    pick(backup)
    const dialog = await screen.findByRole('dialog', { name: 'Import this backup?' })
    await settle()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import' }))
    await waitFor(async () => expect(await titles()).toEqual(['From the file']))
    expect(save).not.toHaveBeenCalled()
  })

  it('refuses a file that is not a backup, and says why', async () => {
    await addGame('Mine')
    render(<App />)
    pick('{"hello": 1}')
    expect((await screen.findByRole('alert')).textContent).toMatch(/can't be imported/i)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await titles()).toEqual(['Mine'])
  })
})
