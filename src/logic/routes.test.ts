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
    expect(parseRoute('#/settings')).toEqual({ screen: 'settings' })
    expect(parseRoute('#/add-game')).toEqual({ screen: 'addGame' })
    expect(parseRoute('#/achievements')).toEqual({ screen: 'achievements' })
    expect(parseRoute('#/start-session')).toEqual({ screen: 'startSession' })
    expect(parseRoute('#/end-session')).toEqual({ screen: 'endSession' })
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

describe('routeHash', () => {
  it('writes each screen as a hash that parses back to the same route', () => {
    expect(routeHash({ screen: 'home' })).toBe('#/')
    expect(routeHash({ screen: 'entry' })).toBe('#/entry')
    expect(routeHash({ screen: 'addGame' })).toBe('#/add-game')
    for (const screen of SCREENS) {
      expect(parseRoute(routeHash({ screen }))).toEqual({ screen })
    }
  })
})
