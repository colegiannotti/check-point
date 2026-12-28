// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { HomeDashboard, LogEntry } from '../../logic'
import { DashboardCard } from './DashboardCard'

const T = '2026-12-10T00:00:00.000Z'
const entry = (id: string, text: string, type: LogEntry['type'] = null): LogEntry => ({
  id,
  createdAt: T,
  updatedAt: T,
  deletedAt: null,
  gameId: 'g',
  playthroughId: null,
  sessionId: null,
  loggedAt: T,
  text,
  type,
})

const full: HomeDashboard = {
  gameId: 'g',
  title: 'Final Fantasy VII Rebirth',
  coverArtUrl: 'https://example.test/cover.jpg',
  trophyProgressPercent: 18,
  totalMinutes: 505,
  sessionCount: 3,
  untimedCount: 0,
  latestEntry: entry('e', 'Chocobo racing is great'),
  nextSessionNote: entry('n', 'Finish the Junon chapter', 'nextSessionNote'),
}

afterEach(cleanup)

describe('DashboardCard', () => {
  it('says when the playtime is missing untimed sessions', () => {
    const { rerender } = render(<DashboardCard dashboard={{ ...full, untimedCount: 1 }} />)
    expect(screen.getByText('+ 1 untimed session')).toBeTruthy()
    rerender(<DashboardCard dashboard={{ ...full, untimedCount: 2 }} />)
    expect(screen.getByText('+ 2 untimed sessions')).toBeTruthy()
    rerender(<DashboardCard dashboard={full} />)
    expect(screen.queryByText(/untimed/)).toBeNull()
  })

  it('shows title, cover, playtime, sessions, entry, next-session note and trophy %', () => {
    render(<DashboardCard dashboard={full} />)
    expect(screen.getByRole('heading', { name: 'Final Fantasy VII Rebirth' })).toBeTruthy()
    expect(screen.getByRole('img').getAttribute('src')).toBe('https://example.test/cover.jpg')
    expect(screen.getByText('8h 25m')).toBeTruthy()
    expect(screen.getByText('3 sessions')).toBeTruthy()
    expect(screen.getByText('Chocobo racing is great')).toBeTruthy()
    expect(screen.getByText('Finish the Junon chapter')).toBeTruthy()
    expect(screen.getByText('18%')).toBeTruthy()
  })

  it('says "1 session", not "1 sessions"', () => {
    render(<DashboardCard dashboard={{ ...full, sessionCount: 1 }} />)
    expect(screen.getByText('1 session')).toBeTruthy()
  })

  it('shows a lettered tile instead of an image when there is no cover art', () => {
    render(<DashboardCard dashboard={{ ...full, coverArtUrl: null }} />)
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText('F')).toBeTruthy()
  })

  it('hides the rows that have no data instead of showing blanks', () => {
    render(
      <DashboardCard
        dashboard={{ ...full, trophyProgressPercent: null, latestEntry: null, nextSessionNote: null }}
      />,
    )
    expect(screen.queryByText(/Trophies/)).toBeNull()
    expect(screen.queryByText(/Last entry/)).toBeNull()
    expect(screen.queryByText(/Next time/)).toBeNull()
  })

  it('links each note to its own edit screen', () => {
    render(<DashboardCard dashboard={full} />)
    expect(screen.getByRole('link', { name: /Chocobo racing is great/ }).getAttribute('href')).toBe('#/entry/e')
    expect(screen.getByRole('link', { name: /Finish the Junon chapter/ }).getAttribute('href')).toBe('#/entry/n')
  })
})
