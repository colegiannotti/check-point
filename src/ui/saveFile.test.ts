// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { saveFile } from './saveFile'

const clicked: { name: string; href: string }[] = []

/** `coarse`: a finger is the main pointer (a phone), so files go to the share sheet. */
function device({ coarse, share }: { coarse: boolean; share?: (data: ShareData) => Promise<void> }) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' && coarse }))
  Object.assign(navigator, { share, canShare: share && ((data: ShareData) => data.files?.length === 1) })
}

beforeEach(() => {
  clicked.length = 0
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:backup')
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push({ name: this.download, href: this.href })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Object.assign(navigator, { share: undefined, canShare: undefined })
})

test('on a phone the file goes to the share sheet, and nothing downloads', async () => {
  const share = vi.fn(async (_data: ShareData) => {})
  device({ coarse: true, share })
  expect(await saveFile('{"a":1}', 'backup.json')).toBe('saved')
  const file = share.mock.calls[0][0].files![0]
  expect([file.name, file.type, await file.text()]).toEqual(['backup.json', 'application/json', '{"a":1}'])
  expect(clicked).toEqual([])
})

test('closing the share sheet is "cancelled", not an error', async () => {
  device({ coarse: true, share: () => Promise.reject(new DOMException('closed', 'AbortError')) })
  expect(await saveFile('{}', 'backup.json')).toBe('cancelled')
  expect(clicked).toEqual([])
})

test('any other share failure is an error', async () => {
  device({ coarse: true, share: () => Promise.reject(new DOMException('no', 'NotAllowedError')) })
  await expect(saveFile('{}', 'backup.json')).rejects.toThrow('no')
})

test('on a computer it downloads, even if the browser can share', async () => {
  const share = vi.fn(async () => {})
  device({ coarse: false, share })
  expect(await saveFile('{}', 'backup.json')).toBe('saved')
  expect(share).not.toHaveBeenCalled()
  expect(clicked).toEqual([{ name: 'backup.json', href: 'blob:backup' }])
})

test('a phone that cannot share files downloads', async () => {
  device({ coarse: true })
  expect(await saveFile('{}', 'backup.json')).toBe('saved')
  expect(clicked).toHaveLength(1)
})
