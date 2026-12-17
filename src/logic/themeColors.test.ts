import { describe, expect, it } from 'vitest'
import { colorHue, forbiddenThemeColors } from './themeColors'

describe('colorHue', () => {
  it('reads the hue of hex colors in degrees', () => {
    expect(colorHue('#ff0000')).toBe(0)
    expect(colorHue('#00ff00')).toBe(120)
    expect(colorHue('#0000ff')).toBe(240)
    expect(colorHue('#f00')).toBe(0)
    expect(colorHue('#ffff00')).toBe(60)
  })

  it('reads rgb() and rgba()', () => {
    expect(colorHue('rgb(0, 0, 255)')).toBe(240)
    expect(colorHue('rgba(255, 0, 0, 0.5)')).toBe(0)
    expect(colorHue('rgb(0 255 0 / 40%)')).toBe(120)
  })

  it('returns null for greys, which have no hue', () => {
    expect(colorHue('#0b0b12')).not.toBeNull() // a tinted near-black still has a hue
    expect(colorHue('#808080')).toBeNull()
    expect(colorHue('#ffffff')).toBeNull()
  })
})

describe('forbiddenThemeColors', () => {
  it('passes purples, blues, cyans and greys', () => {
    const css = `:root {
      --bg: #0b0b12;
      --primary: #8b5cf6;
      --accent: rgb(34, 211, 238);
      --text: #f2f2f7;
      --line: #ffffff1a;
    }`
    expect(forbiddenThemeColors(css)).toEqual([])
  })

  it('flags red, orange and yellow outside --error', () => {
    const css = `:root {
      --primary: #8b5cf6;
      --warm: #ff8800;
      --gold: rgb(250, 204, 21);
      --pink-red: #f43f5e;
    }`
    expect(forbiddenThemeColors(css)).toEqual([
      { name: '--warm', value: '#ff8800' },
      { name: '--gold', value: 'rgb(250, 204, 21)' },
      { name: '--pink-red', value: '#f43f5e' },
    ])
  })

  it('allows red in --error and variables named after it', () => {
    const css = `:root { --error: #ff453a; --error-soft: rgba(255, 69, 58, 0.15); }`
    expect(forbiddenThemeColors(css)).toEqual([])
  })

  it('flags warm colors used directly in rules too', () => {
    const css = `.x { color: #ff0000; } .y { --ok: #8b5cf6; }`
    expect(forbiddenThemeColors(css)).toEqual([{ name: 'color', value: '#ff0000' }])
  })

  it('ignores very dark and almost grey tints, which read as neutral', () => {
    // #120b0b is near-black with a red tint; nobody sees it as red.
    const css = `:root { --a: #120b0b; --b: #f7f2f2; }`
    expect(forbiddenThemeColors(css)).toEqual([])
  })
})
