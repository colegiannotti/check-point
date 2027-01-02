import { describe, expect, it } from 'vitest'
import { parseRoute, routeHash, SCREENS } from './routes'

describe('parseRoute', () => {
  it('reads Home from an empty hash, "#" and "#/"', () => {
    expect(parseRoute('')).toEqual({ screen: 'home' })
    expect(parseRoute('#')).toEqual({ screen: 'home' })
    expect(parseRoute('#/')).toEqual({ screen: 'home' })
  })

  it('reads the other screens', () => {
    expect(parseRoute('#/entry')).toEqual({ screen: 'entry' })
    expect(parseRoute('#/library')).toEqual({ screen: 'library' })
    expect(parseRoute('#/settings')).toEqual({ screen: 'settings' })
    expect(parseRoute('#/achievements')).toEqual({ screen: 'achievements' })
  })

  it('ignores a trailing slash and letter case', () => {
    expect(parseRoute('#/settings/')).toEqual({ screen: 'settings' })
    expect(parseRoute('#/Settings')).toEqual({ screen: 'settings' })
  })

  it('sends an unknown address to Home', () => {
    expect(parseRoute('#/nope')).toEqual({ screen: 'home' })
    expect(parseRoute('#/settings/extra')).toEqual({ screen: 'home' })
    expect(parseRoute('garbage')).toEqual({ screen: 'home' })
  })
})

describe('edit entry address', () => {
  const entryId = '3f0c2a9e-5b1d-4c7a-9e2f-0a1b2c3d4e5f'

  it('carries the entry id, so a reload stays on that entry', () => {
    expect(routeHash({ screen: 'editEntry', entryId })).toBe(`#/entry/${entryId}`)
    expect(parseRoute(`#/entry/${entryId}`)).toEqual({ screen: 'editEntry', entryId })
    expect(parseRoute(`#/Entry/${entryId}/`)).toEqual({ screen: 'editEntry', entryId })
  })

  it('without an id is New Entry; with extra parts is unknown', () => {
    expect(parseRoute('#/entry/')).toEqual({ screen: 'entry' })
    expect(parseRoute(`#/entry/${entryId}/extra`)).toEqual({ screen: 'home' })
  })
})

describe('edit game address', () => {
  it('carries the game id', () => {
    expect(routeHash({ screen: 'editGame', gameId: 'g-1' })).toBe('#/edit-game/g-1')
    expect(parseRoute('#/edit-game/g-1')).toEqual({ screen: 'editGame', gameId: 'g-1' })
    expect(parseRoute('#/edit-game')).toEqual({ screen: 'home' })
  })
})

describe('game address', () => {
  it('carries the game id', () => {
    expect(routeHash({ screen: 'game', gameId: 'g-1' })).toBe('#/game/g-1')
    expect(parseRoute('#/game/g-1')).toEqual({ screen: 'game', gameId: 'g-1' })
    expect(parseRoute('#/game')).toEqual({ screen: 'home' })
  })
})

describe('session addresses', () => {
  it('carry the session id, so a reload stays on that session', () => {
    expect(routeHash({ screen: 'startClock', sessionId: 's-1' })).toBe('#/start/s-1')
    expect(routeHash({ screen: 'stop', sessionId: 's-1' })).toBe('#/stop/s-1')
    expect(parseRoute('#/start/s-1')).toEqual({ screen: 'startClock', sessionId: 's-1' })
    expect(parseRoute('#/stop/s-1/')).toEqual({ screen: 'stop', sessionId: 's-1' })
    expect(parseRoute('#/stop')).toEqual({ screen: 'home' })
  })
})

describe('checkpoint address', () => {
  it('carries the playthrough id, so a reload stays on that game', () => {
    expect(routeHash({ screen: 'checkpoint', playthroughId: 'p-1' })).toBe('#/checkpoint/p-1')
    expect(parseRoute('#/checkpoint/p-1/')).toEqual({ screen: 'checkpoint', playthroughId: 'p-1' })
    expect(parseRoute('#/checkpoint')).toEqual({ screen: 'home' })
  })
})

describe('add game address', () => {
  it('says which stage the form starts on: the backlog, or up next from Home', () => {
    expect(routeHash({ screen: 'addGame', stage: 'backlog' })).toBe('#/add-game')
    expect(routeHash({ screen: 'addGame', stage: 'upNext' })).toBe('#/add-game/up-next')
    expect(parseRoute('#/add-game')).toEqual({ screen: 'addGame', stage: 'backlog' })
    expect(parseRoute('#/Add-Game/up-next/')).toEqual({ screen: 'addGame', stage: 'upNext' })
    expect(parseRoute('#/add-game/nope')).toEqual({ screen: 'home' })
  })
})

describe('notes address', () => {
  it('carries the game id, so a reload stays on that list', () => {
    expect(routeHash({ screen: 'notes', gameId: 'g-1' })).toBe('#/notes/g-1')
    expect(parseRoute('#/notes/g-1/')).toEqual({ screen: 'notes', gameId: 'g-1' })
    expect(parseRoute('#/notes')).toEqual({ screen: 'home' })
  })
})

describe('play history addresses (P4a.6)', () => {
  it('carry the id of what they show', () => {
    const routes = [
      ['#/history/g-1', { screen: 'history', gameId: 'g-1' }],
      ['#/session/s-1', { screen: 'session', sessionId: 's-1' }],
      ['#/clock/r-1', { screen: 'editClock', readingId: 'r-1' }],
      ['#/add-clock/p-1', { screen: 'addClock', playthroughId: 'p-1' }],
    ] as const
    for (const [hash, route] of routes) {
      expect(routeHash(route)).toBe(hash)
      expect(parseRoute(`${hash}/`)).toEqual(route)
    }
    expect(parseRoute('#/add-clock')).toEqual({ screen: 'home' })
  })
})

describe('routeHash', () => {
  it('writes each screen as a hash that parses back to the same route', () => {
    expect(routeHash({ screen: 'home' })).toBe('#/')
    expect(routeHash({ screen: 'entry' })).toBe('#/entry')
    for (const screen of SCREENS) {
      expect(parseRoute(routeHash({ screen }))).toEqual({ screen })
    }
  })
})
