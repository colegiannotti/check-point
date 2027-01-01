// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HomeDashboard } from '../../logic'
import { DashboardCard } from './DashboardCard'

const full: HomeDashboard = {
  gameId: 'g',
  title: 'Final Fantasy VII Rebirth',
  coverArtUrl: 'https://example.test/cover.jpg',
  trophyProgressPercent: 18,
  totalMinutes: 505,
  week: null,
  sessionCount: 3,
  untimedCount: 0,
  lastPlayed: '3 weeks ago',
  leftOff: { id: 'n', text: 'Finish the Junon chapter', ago: '4 weeks ago' },
  recentNotes: [{ id: 'e', text: 'Chocobo racing is great', day: 'Sun, Dec 20' }],
  noteCount: 6,
}
const noop = () => {}

afterEach(cleanup)

describe('DashboardCard', () => {
  it('says when the playtime is missing untimed sessions', () => {
    const { rerender } = render(<DashboardCard dashboard={{ ...full, untimedCount: 1 }} onDone={noop} />)
    expect(screen.getByText('+ 1 untimed session')).toBeTruthy()
    rerender(<DashboardCard dashboard={{ ...full, untimedCount: 2 }} onDone={noop} />)
    expect(screen.getByText('+ 2 untimed sessions')).toBeTruthy()
    rerender(<DashboardCard dashboard={full} onDone={noop} />)
    expect(screen.queryByText(/untimed/)).toBeNull()
  })

  it('shows title, cover, playtime, sessions, entry, next-session note and trophy %', () => {
    render(<DashboardCard dashboard={full} onDone={noop} />)
    expect(screen.getByRole('heading', { name: 'Final Fantasy VII Rebirth' })).toBeTruthy()
    expect(screen.getByRole('img').getAttribute('src')).toBe('https://example.test/cover.jpg')
    expect(screen.getByText('8h 25m')).toBeTruthy()
    expect(screen.getByText('3 sessions')).toBeTruthy()
    expect(screen.getByText('Chocobo racing is great')).toBeTruthy()
    expect(screen.getByText('Finish the Junon chapter')).toBeTruthy()
    expect(screen.getByText('18%')).toBeTruthy()
  })

  it('says "1 session", not "1 sessions"', () => {
    render(<DashboardCard dashboard={{ ...full, sessionCount: 1 }} onDone={noop} />)
    expect(screen.getByText('1 session')).toBeTruthy()
  })

  it('shows a lettered tile instead of an image when there is no cover art', () => {
    render(<DashboardCard dashboard={{ ...full, coverArtUrl: null }} onDone={noop} />)
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText('F')).toBeTruthy()
  })

  it('shows the ages: when I last played, and how old the next step is', () => {
    render(<DashboardCard dashboard={full} onDone={noop} />)
    expect(screen.getByText('Last played 3 weeks ago')).toBeTruthy()
    expect(screen.getByText(/Where you left off · 4 weeks ago/)).toBeTruthy()
    expect(screen.getByText('Sun, Dec 20')).toBeTruthy()
  })

  it('hides the rows that have no data instead of showing blanks', () => {
    render(
      <DashboardCard
        dashboard={{ ...full, trophyProgressPercent: null, lastPlayed: null, leftOff: null, recentNotes: [], noteCount: 0 }}
        onDone={noop}
      />,
    )
    expect(screen.queryByText(/Trophies|Last played|Where you left off|Your notes/)).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['#/game/g']) // only the title
  })

  it('links each note to its edit screen, and the count to the list', () => {
    render(<DashboardCard dashboard={full} onDone={noop} />)
    expect(screen.getByRole('link', { name: /Chocobo racing is great/ }).getAttribute('href')).toBe('#/entry/e')
    expect(screen.getByRole('link', { name: /Finish the Junon chapter/ }).getAttribute('href')).toBe('#/entry/n')
    expect(screen.getByRole('link', { name: 'All 6 notes' }).getAttribute('href')).toBe('#/notes/g')
  })

  it('Done reports the next step, and drops the second tap of a double tap wherever it lands', () => {
    const onDone = vi.fn()
    render(<DashboardCard dashboard={full} onDone={onDone} />)
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone.mock.calls).toEqual([['n']])
    // fireEvent returns false when the tap was cancelled.
    expect(fireEvent.click(screen.getByRole('link', { name: /Chocobo/ }))).toBe(false)
  })
})
