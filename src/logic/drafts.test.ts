import { describe, expect, it } from 'vitest'
import {
  editFormValues,
  entryFormGame,
  nextEditDraft,
  nextNewDraft,
  readEditDraft,
  readNewDraft,
  undoDraft,
  waitingNote,
  type NewEntryDraft,
} from './drafts'
import type { Game, LogEntry, Session } from './types'

const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 22, hh, mm)).toISOString()
const base = { createdAt: at(1), updatedAt: at(1), deletedAt: null }

const draft = (extra: Partial<NewEntryDraft> = {}): NewEntryDraft => ({
  gameId: 'ff7',
  text: 'Beat the Scorp',
  type: null,
  startedAt: at(20),
  ...extra,
})
const game = (id: string, title: string, deletedAt: string | null = null): Game => ({
  ...base,
  id,
  title,
  deletedAt,
  coverArtUrl: null,
  stage: 'playing',
  upNextPosition: null,
  releaseDate: null,
  dayOne: false,
  completionGoal: 'none',
  trophyProgressPercent: null,
  missableNotes: '',
  reviewText: '',
  tier: null,
  loggingStyle: null,
  endless: false,
  platform: null,
})
const session = (id: string, deletedAt: string | null = null): Session => ({
  ...base,
  id,
  deletedAt,
  playthroughId: 'p',
  startedAt: at(19),
  endedAt: at(21),
  endState: 'known',
  stillPlayingAt: null,
})
const entry: LogEntry = {
  ...base,
  id: 'e',
  gameId: 'ff7',
  playthroughId: 'p',
  sessionId: 's1',
  loggedAt: at(20),
  text: 'Beat the Scorpion',
  type: 'thought',
  doneAt: null,
}

describe('nextNewDraft', () => {
  it('starts at the first character and keeps that time while typing goes on', () => {
    const first = nextNewDraft(null, { gameId: 'ff7', text: 'B', type: null }, at(20))
    expect(first).toEqual({ gameId: 'ff7', text: 'B', type: null, startedAt: at(20) })
    expect(nextNewDraft(first, { gameId: 'ff7', text: 'Be', type: 'thought' }, at(23))).toEqual({
      gameId: 'ff7',
      text: 'Be',
      type: 'thought',
      startedAt: at(20),
    })
  })

  it('is nothing when the box is blank and no type is picked', () => {
    expect(nextNewDraft(draft(), { gameId: 'ff7', text: ' ', type: null }, at(21))).toBeNull()
  })

  it('a type picked before any text is kept, but the note starts with its text', () => {
    const picked = nextNewDraft(null, { gameId: 'ff7', text: '', type: 'planNote' }, at(20))
    expect(picked).toMatchObject({ text: '', type: 'planNote' })
    expect(nextNewDraft(picked, { gameId: 'ff7', text: 'G', type: 'planNote' }, at(22))?.startedAt).toBe(at(22))
  })
})

describe('undoDraft', () => {
  it('gives the old note back when nothing new was written', () => {
    expect(undoDraft(null, draft())).toEqual(draft())
    expect(undoDraft(draft({ text: '', type: 'thought' }), draft())).toEqual(draft())
  })

  it('never replaces a newer note', () => {
    expect(undoDraft(draft({ text: 'newer' }), draft())).toBeNull()
  })
})

describe('entryFormGame', () => {
  const games = [game('ff7', 'Final Fantasy VII'), game('ns', 'Nine Sols'), game('gone', 'Gone', at(2))]
  const current = { gameId: 'ns', title: 'Nine Sols', coverArtUrl: null }

  it("a note goes to the game it was started for, even if the current game changed", () => {
    expect(entryFormGame(draft(), games, current)?.title).toBe('Final Fantasy VII')
    expect(entryFormGame(draft(), games, null)?.title).toBe('Final Fantasy VII')
  })

  it('with no text waiting, the current game', () => {
    expect(entryFormGame(null, games, current)).toBe(current)
    expect(entryFormGame(draft({ text: '', type: 'thought' }), games, current)).toBe(current)
  })

  it('falls back to the current game when the draft’s game is deleted or unknown', () => {
    expect(entryFormGame(draft({ gameId: 'gone' }), games, current)).toBe(current)
    expect(entryFormGame(draft({ gameId: 'nope' }), games, current)).toBe(current)
  })
})

describe('waitingNote (the line on Home)', () => {
  const games = [game('ff7', 'Final Fantasy VII')]
  it('names the game and the text', () => {
    expect(waitingNote(draft({ text: ' Beat it ' }), games)).toEqual({ title: 'Final Fantasy VII', text: 'Beat it' })
    expect(waitingNote(draft({ gameId: 'nope' }), games)).toEqual({ title: null, text: 'Beat the Scorp' })
  })
  it('is nothing without text', () => {
    expect(waitingNote(null, games)).toBeNull()
    expect(waitingNote(draft({ text: ' ', type: 'thought' }), games)).toBeNull()
  })
})

describe('edit drafts', () => {
  const sessions = [session('s1'), session('s2')]
  const saved = { text: entry.text, type: entry.type, sessionId: 's1' }

  it('exist only while something differs from the saved entry, blank text included', () => {
    expect(nextEditDraft(entry, saved, sessions)).toBeNull()
    expect(nextEditDraft(entry, { ...saved, text: '' }, sessions)).toEqual({ ...saved, text: '' })
    expect(nextEditDraft(entry, { ...saved, sessionId: null }, sessions)).toEqual({ ...saved, sessionId: null })
  })

  it('open over the saved entry; without one the form shows the entry', () => {
    expect(editFormValues(entry, null, sessions)).toEqual(saved)
    const unfinished = { text: 'Beat the Sc', type: null, sessionId: 's2' }
    expect(editFormValues(entry, unfinished, sessions)).toEqual(unfinished)
  })

  it("a draft's session that is gone falls back to the entry's own", () => {
    const unfinished = { text: 'x', type: null, sessionId: 's2' }
    expect(editFormValues(entry, unfinished, [session('s1')])).toEqual({ text: 'x', type: null, sessionId: 's1' })
  })
})

describe('reading stored drafts', () => {
  it('returns what was stored', () => {
    expect(readNewDraft(JSON.stringify(draft({ type: 'planNote' })))).toEqual(draft({ type: 'planNote' }))
    const edit = { text: 'x', type: null, sessionId: null }
    expect(readEditDraft(JSON.stringify(edit))).toEqual(edit)
  })

  it('damaged or missing storage reads as no draft', () => {
    for (const raw of [null, '', '{', 'null', '5', '{"text":3}']) {
      expect(readNewDraft(raw), String(raw)).toBeNull()
      expect(readEditDraft(raw), String(raw)).toBeNull()
    }
    expect(readNewDraft(JSON.stringify(draft({ startedAt: 'yesterday' })))).toBeNull()
  })

  it('an unknown type is dropped, never the text', () => {
    expect(readNewDraft(JSON.stringify({ ...draft(), type: 'poem' }))).toEqual(draft())
  })
})
