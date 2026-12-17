import { describe, expect, it } from 'vitest'
import { parseRoute, routeHash } from './routes'

describe('parseRoute', () => {
  it('reads Home from an empty hash, "#" and "#/"', () => {
    expect(parseRoute('')).toEqual({ screen: 'home' })
    expect(parseRoute('#')).toEqual({ screen: 'home' })
    expect(parseRoute('#/')).toEqual({ screen: 'home' })
  })

  it('reads the other screens', () => {
    expect(parseRoute('#/entry')).toEqual({ screen: 'entry' })
    expect(parseRoute('#/settings')).toEqual({ screen: 'settings' })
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

describe('routeHash', () => {
  it('writes each screen as a hash that parses back to the same route', () => {
    expect(routeHash({ screen: 'home' })).toBe('#/')
    expect(routeHash({ screen: 'entry' })).toBe('#/entry')
    for (const screen of ['home', 'entry', 'settings'] as const) {
      expect(parseRoute(routeHash({ screen }))).toEqual({ screen })
    }
  })
})
