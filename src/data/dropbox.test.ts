import { describe, expect, it, vi } from 'vitest'
import { createDropbox, DropboxError } from './dropbox'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
function setup(...answers: (Response | Error)[]) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
    const answer = answers.shift()
    if (answer === undefined) throw new Error('unexpected request')
    if (answer instanceof Error) throw answer
    return answer
  })
  return { fetch, dropbox: createDropbox({ appKey: 'key', fetch: fetch as unknown as typeof globalThis.fetch }) }
}
const failure = async (promise: Promise<unknown>) => {
  const error = await promise.then(() => null, (e: unknown) => e)
  expect(error).toBeInstanceOf(DropboxError)
  return error as DropboxError
}

describe('connecting', () => {
  it('makes a link that asks for lasting access without a secret', async () => {
    const { dropbox } = setup()
    // The example from the PKCE standard (RFC 7636, appendix B).
    const url = new URL(await dropbox.connectUrl('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'))
    expect(url.origin + url.pathname).toBe('https://www.dropbox.com/oauth2/authorize')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'key',
      response_type: 'code',
      token_access_type: 'offline',
      code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      code_challenge_method: 'S256',
    })
  })

  it('makes a new verifier every time, long enough for the standard', () => {
    const { dropbox } = setup()
    const one = dropbox.newVerifier()
    expect(one).toMatch(/^[\w-]{43}$/)
    expect(dropbox.newVerifier()).not.toBe(one)
  })

  it('trades the pasted code for lasting access', async () => {
    const { dropbox, fetch } = setup(json(200, { refresh_token: 'lasting', access_token: 'a', expires_in: 14400 }))
    expect(await dropbox.finishConnecting(' code \n', 'verifier')).toBe('lasting')
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('https://api.dropboxapi.com/oauth2/token')
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      grant_type: 'authorization_code', code: 'code', code_verifier: 'verifier', client_id: 'key',
    })
  })

  it('says to get a new code when Dropbox refuses it', async () => {
    const { dropbox } = setup(json(400, { error: 'invalid_grant' }))
    expect((await failure(dropbox.finishConnecting('old', 'v'))).message).toMatch(/new code/)
  })
})

describe('upload', () => {
  const renewed = () => json(200, { access_token: 'short', expires_in: 14400 })

  it('renews access, then replaces the file at that path', async () => {
    const { dropbox, fetch } = setup(renewed(), json(200, {}))
    await dropbox.upload('lasting', '/a.json', '{"é":1}')
    expect(Object.fromEntries(fetch.mock.calls[0][1].body as URLSearchParams)).toEqual({
      grant_type: 'refresh_token', refresh_token: 'lasting', client_id: 'key',
    })
    const [url, init] = fetch.mock.calls[1]
    expect(url).toBe('https://content.dropboxapi.com/2/files/upload')
    const headers = init.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer short')
    expect(JSON.parse(headers['Dropbox-API-Arg'])).toEqual({ path: '/a.json', mode: 'overwrite', mute: true })
    expect(await new Response(init.body).text()).toBe('{"é":1}')
  })

  it.each([
    ['access was removed', [json(400, { error: 'invalid_grant' })], true, /connect/i],
    ['the access is not accepted', [renewed(), json(401, { error: { '.tag': 'invalid_access_token' } })], true, /connect/i],
    ['the permission was not ticked', [renewed(), json(401, { error: { '.tag': 'missing_scope' } })], true, /files\.content\.write/],
    ['Dropbox is full', [renewed(), json(409, { error_summary: 'path/insufficient_space/..' })], false, /full/],
    ['Dropbox has trouble', [renewed(), new Response('oops', { status: 503 })], false, /503/],
    ['there is no internet', [new TypeError('Load failed')], false, /reach Dropbox/],
    ['renewing has trouble', [new Response('oops', { status: 500 })], false, /500/],
  ])('when %s', async (_what, answers, refused, message) => {
    const { dropbox } = setup(...answers)
    const error = await failure(dropbox.upload('lasting', '/a.json', 'x'))
    expect(error.refused).toBe(refused)
    expect(error.message).toMatch(message)
  })
})
