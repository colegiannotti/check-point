// Guard for SPEC's color rule: red, orange and yellow are not theme colors;
// they are kept for errors and destructive-action warnings (--error*).
//
// Reads hex (#rgb, #rgba, #rrggbb, #rrggbbaa) and rgb()/rgba() colors, which
// is all theme.css uses. Named colors and hsl() are not checked, so keep
// theme colors in those two forms.

/** Hues counted as red, orange or yellow, in degrees (0 = red, 60 = yellow). */
const WARM_HUE_MAX = 70
const WARM_HUE_MIN_WRAP = 340

/** Below this saturation or outside this lightness band a color reads as neutral. */
const NEUTRAL_SATURATION = 0.25
const NEUTRAL_DARK = 0.15
const NEUTRAL_LIGHT = 0.92

type Rgb = { r: number; g: number; b: number }

const COLOR_TOKEN = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi

function parseColor(text: string): Rgb | null {
  const t = text.trim().toLowerCase()
  if (t.startsWith('#')) {
    let hex = t.slice(1)
    if (hex.length === 3 || hex.length === 4) {
      hex = [...hex].map((c) => c + c).join('')
    }
    if (hex.length !== 6 && hex.length !== 8) return null
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
    }
  }
  const m = t.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/)
  if (!m) return null
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) }
}

function hsl({ r, g, b }: Rgb): { h: number | null; s: number; l: number } {
  const [rf, gf, bf] = [r / 255, g / 255, b / 255]
  const max = Math.max(rf, gf, bf)
  const min = Math.min(rf, gf, bf)
  const d = max - min
  const l = (max + min) / 2
  if (d === 0) return { h: null, s: 0, l }
  const s = d / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === rf) h = ((gf - bf) / d) % 6
  else if (max === gf) h = (bf - rf) / d + 2
  else h = (rf - gf) / d + 4
  h = Math.round(h * 60)
  if (h < 0) h += 360
  return { h, s, l }
}

/** Hue in degrees (0–359), or null for greys and unreadable colors. */
export function colorHue(color: string): number | null {
  const rgb = parseColor(color)
  return rgb ? hsl(rgb).h : null
}

function isWarm(color: string): boolean {
  const rgb = parseColor(color)
  if (!rgb) return false
  const { h, s, l } = hsl(rgb)
  if (h === null) return false
  if (s < NEUTRAL_SATURATION || l < NEUTRAL_DARK || l > NEUTRAL_LIGHT) return false
  return h <= WARM_HUE_MAX || h >= WARM_HUE_MIN_WRAP
}

function isErrorName(name: string): boolean {
  return name === '--error' || name.startsWith('--error-')
}

/** Every red/orange/yellow color in a stylesheet outside the --error variables. */
export function forbiddenThemeColors(css: string): { name: string; value: string }[] {
  const found: { name: string; value: string }[] = []
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const decl of text.matchAll(/([\w-]+)\s*:\s*([^;{}]+)/g)) {
    const [, name, value] = decl
    if (isErrorName(name)) continue
    for (const token of value.matchAll(COLOR_TOKEN)) {
      if (isWarm(token[0])) found.push({ name, value: token[0] })
    }
  }
  return found
}
