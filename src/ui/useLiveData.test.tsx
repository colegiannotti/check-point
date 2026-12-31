// @vitest-environment happy-dom
// happy-dom gives this file a fake browser page (document, window) so React can
// render into it. fake-indexeddb gives it an in-memory database.
import 'fake-indexeddb/auto'
import { Component, type ReactNode } from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CheckpointDB, createRepos, type NewRecord, type Repos } from '../data'
import { useLiveData } from './useLiveData'

const gameInput: NewRecord<'games'> = {
  title: 'Hollow Knight',
  coverArtUrl: null,
  stage: 'playing',
  upNextPosition: null,
  releaseDate: '2017-02-24',
  dayOne: false,
  completionGoal: 'none',
  trophyProgressPercent: null,
  missableNotes: '',
  reviewText: '',
  tier: null,
  loggingStyle: null,
  endless: false,
  platform: null,
}

let db: CheckpointDB
let repos: Repos
let dbCount = 0
let renders = 0

beforeEach(() => {
  db = new CheckpointDB(`checkpoint-hook-test-${++dbCount}`)
  repos = createRepos(db)
  renders = 0
})

afterEach(async () => {
  cleanup()
  await db.delete()
})

function GameCount() {
  renders++
  const games = useLiveData(() => repos.games.list(), [])
  return <p>{games === undefined ? 'Loading' : `${games.length} games`}</p>
}

describe('useLiveData', () => {
  it('shows loading, then the data, then re-renders after a record is added', async () => {
    render(<GameCount />)
    expect(screen.getByText('Loading')).toBeTruthy()
    expect(await screen.findByText('0 games')).toBeTruthy()
    const rendersBefore = renders

    await act(() => repos.games.create(gameInput))

    expect(await screen.findByText('1 games')).toBeTruthy()
    expect(renders).toBeGreaterThan(rendersBefore)
  })

  it('restarts when deps change, and never shows the old result for the new deps', async () => {
    await repos.games.create(gameInput) // one 'playing' game, no 'backlog' games
    function StageCount({ stage }: { stage: string }) {
      const games = useLiveData(async () => (await repos.games.list()).filter((g) => g.stage === stage), [stage])
      return <p>{games === undefined ? 'Loading' : `${stage}: ${games.length}`}</p>
    }
    const { rerender } = render(<StageCount stage="playing" />)
    expect(await screen.findByText('playing: 1')).toBeTruthy()

    rerender(<StageCount stage="backlog" />)
    expect(screen.queryByText('backlog: 1')).toBeNull() // the playing count, mislabelled
    expect(screen.getByText('Loading')).toBeTruthy()
    expect(await screen.findByText('backlog: 0')).toBeTruthy()
  })

  it('throws a failed read during render, so it is not silently swallowed', async () => {
    function Broken() {
      useLiveData(() => Promise.reject(new Error('boom')), [])
      return <p>fine</p>
    }
    // Stand-in for an error screen: catches what a child throws while rendering.
    class Catch extends Component<{ children: ReactNode }, { message: string | null }> {
      state = { message: null }
      static getDerivedStateFromError(error: Error) {
        return { message: error.message }
      }
      render() {
        return this.state.message === null ? this.props.children : <p>Caught: {this.state.message}</p>
      }
    }
    const quiet = console.error
    console.error = () => {} // React logs caught errors; keep the test output clean
    try {
      render(
        <Catch>
          <Broken />
        </Catch>,
      )
      expect(await screen.findByText('Caught: boom')).toBeTruthy()
    } finally {
      console.error = quiet
    }
  })
})
