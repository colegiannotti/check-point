// Talks to Dropbox for the automatic backup (P2.21): connect, renew access,
// upload a file. Nothing here knows about the journal.
//
// Why no secret: a web page can't keep one, since anyone can read its code. The
// PKCE flow replaces it with a random "verifier" made on this phone. Dropbox gets
// only its hash when I approve, and the verifier itself when the code is traded
// in, so a code is useless to anyone who doesn't have the verifier.
//
// Dropbox gives two keys: a refresh token that lasts until I remove the app,
// and from that an access token that works for a few hours. The second one is
// renewed for every upload: one more small request, and no expiry to track.

export interface Dropbox {
  newVerifier(): string
  /** The page where I approve the app. It shows a code to paste back. */
  connectUrl(verifier: string): Promise<string>
  /** Trades the code for a refresh token. */
  finishConnecting(code: string, verifier: string): Promise<string>
  /** Saves the text at that path, replacing what's there. */
  upload(refreshToken: string, path: string, text: string): Promise<void>
}

/** The message is ready to show. */
export class DropboxError extends Error {
  /** True when only connecting again can fix it. */
  readonly refused: boolean
  constructor(message: string, refused: boolean) {
    super(message)
    this.name = 'DropboxError'
    this.refused = refused
  }
}

/** Without a limit, a request that iOS froze could block every later backup. */
const TIMEOUT_MS = 60_000

interface Options {
  /** The app's public name at Dropbox. Not a secret. */
  appKey: string
  fetch?: typeof globalThis.fetch
}

// The default is wrapped because browsers refuse a fetch that was taken off window.
export function createDropbox({ appKey, fetch = (...args) => globalThis.fetch(...args) }: Options): Dropbox {
  async function send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(url, { ...init, method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS) })
    } catch {
      throw new DropboxError("Couldn't reach Dropbox. It will try again by itself.", false)
    }
  }

  const askForToken = (fields: Record<string, string>) =>
    send('https://api.dropboxapi.com/oauth2/token', { body: new URLSearchParams({ ...fields, client_id: appKey }) })

  async function renew(refreshToken: string): Promise<string> {
    const response = await askForToken({ grant_type: 'refresh_token', refresh_token: refreshToken })
    if (response.ok) return ((await response.json()) as { access_token: string }).access_token
    if (response.status === 400 || response.status === 401) {
      throw new DropboxError('Dropbox no longer accepts this connection. Connect it again.', true)
    }
    throw trouble(response)
  }

  return {
    newVerifier: () => base64Url(crypto.getRandomValues(new Uint8Array(32))),

    async connectUrl(verifier) {
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
      const query = new URLSearchParams({
        client_id: appKey,
        response_type: 'code',
        token_access_type: 'offline', // "offline" = lasting access, a refresh token
        code_challenge: base64Url(new Uint8Array(hash)),
        code_challenge_method: 'S256',
      })
      return `https://www.dropbox.com/oauth2/authorize?${query}`
    },

    async finishConnecting(code, verifier) {
      const response = await askForToken({ grant_type: 'authorization_code', code: code.trim(), code_verifier: verifier })
      if (response.ok) return ((await response.json()) as { refresh_token: string }).refresh_token
      if (response.status === 400) {
        throw new DropboxError("That code didn't work. Codes run out quickly: open Dropbox again for a new code.", false)
      }
      throw trouble(response)
    },

    async upload(refreshToken, path, text) {
      const accessToken = await renew(refreshToken)
      const response = await send('https://content.dropboxapi.com/2/files/upload', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/octet-stream',
          // mute: no notification on my devices for every backup.
          'Dropbox-API-Arg': JSON.stringify({ path, mode: 'overwrite', mute: true }),
        },
        body: new TextEncoder().encode(text),
      })
      if (response.ok) return
      const answer = await response.text()
      if (answer.includes('missing_scope')) {
        throw new DropboxError(
          'The Dropbox app may not save files yet. Tick files.content.write under Permissions, then connect again.',
          true,
        )
      }
      if (response.status === 401) {
        throw new DropboxError('Dropbox no longer accepts this connection. Connect it again.', true)
      }
      if (answer.includes('insufficient_space')) throw new DropboxError('Your Dropbox is full.', false)
      throw trouble(response)
    },
  }
}

const trouble = (response: Response) =>
  new DropboxError(`Dropbox had a problem (error ${response.status}). It will try again by itself.`, false)

/** Base64 with the characters that are safe in a web address, as PKCE wants it. */
function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}
