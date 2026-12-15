// Checks the PWA wiring in index.html and public/manifest.webmanifest.
// iOS fails silently on a broken icon path or manifest (you just get a screenshot
// as the home-screen icon), so this test is the alarm for it.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = import.meta.dirname
const publicDir = join(root, 'public')
const indexHtml = readFileSync(join(root, 'index.html'), 'utf8')

type ManifestIcon = { src: string; sizes: string; type: string; purpose?: string }
type Manifest = {
  name: string
  short_name: string
  display: string
  start_url: string
  background_color: string
  theme_color: string
  icons: ManifestIcon[]
}

/** Value of the attribute `attr` on the first tag matching `tagPattern`, or undefined. */
function attrOf(tagPattern: RegExp, attr: string): string | undefined {
  const tag = indexHtml.match(tagPattern)?.[0]
  return tag?.match(new RegExp(`${attr}="([^"]*)"`))?.[1]
}

/** Root-relative URL ("/icons/x.png") → path of the file in public/. */
function publicFile(url: string): string {
  return join(publicDir, url.replace(/^\//, ''))
}

describe('index.html', () => {
  it('links a manifest that exists', () => {
    const href = attrOf(/<link[^>]*rel="manifest"[^>]*>/, 'href')
    expect(href).toBeDefined()
    expect(existsSync(publicFile(href!))).toBe(true)
  })

  it('links an apple-touch-icon that exists', () => {
    const href = attrOf(/<link[^>]*rel="apple-touch-icon"[^>]*>/, 'href')
    expect(href).toBeDefined()
    expect(existsSync(publicFile(href!))).toBe(true)
  })

  it('names the home-screen app Checkpoint', () => {
    expect(attrOf(/<meta[^>]*name="apple-mobile-web-app-title"[^>]*>/, 'content')).toBe('Checkpoint')
    expect(indexHtml).toMatch(/<title>Checkpoint<\/title>/)
  })
})

describe('manifest.webmanifest', () => {
  const manifest = JSON.parse(
    readFileSync(join(publicDir, 'manifest.webmanifest'), 'utf8'),
  ) as Manifest

  it('is named Checkpoint and opens full screen', () => {
    expect(manifest.name).toBe('Checkpoint')
    expect(manifest.short_name).toBe('Checkpoint')
    expect(manifest.display).toBe('standalone')
    expect(manifest.start_url).toBe('/')
  })

  it('uses the same dark color as index.html', () => {
    const themeMeta = attrOf(/<meta[^>]*name="theme-color"[^>]*>/, 'content')
    expect(manifest.theme_color).toBe(themeMeta)
    expect(manifest.background_color).toBe(themeMeta)
  })

  it('has 192 and 512 icons plus a maskable one', () => {
    const sizes = manifest.icons.map((i) => i.sizes)
    expect(sizes).toContain('192x192')
    expect(sizes).toContain('512x512')
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true)
  })

  it('points only at icon files that exist', () => {
    for (const icon of manifest.icons) {
      expect(existsSync(publicFile(icon.src)), icon.src).toBe(true)
    }
  })
})
