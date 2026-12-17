// When the app seeds sample data on start (decided at build time).
//
// - Dev server (`npm run dev`): yes.
// - Cloudflare build of a PR branch (the preview link): yes. Each preview URL
//   is its own site to the browser, so its storage is separate from the real
//   app's, and the seed only ever writes into a completely empty database.
// - Cloudflare build of main (the real app), or a local `npm run build` where
//   no branch is known: no.
//
// vite.config.ts calls this with Cloudflare's WORKERS_CI_BRANCH build variable
// and bakes the answer into the bundle as a constant.

export interface SampleDataPolicyInput {
  /** True in the dev server (Vite's `serve` command). */
  dev: boolean
  /** Git branch being built, from Cloudflare's WORKERS_CI_BRANCH. Unset outside Cloudflare. */
  branch?: string
}

/** The production branch. Its builds are the real app and never get sample data. */
export const PRODUCTION_BRANCH = 'main'

export function shouldSeedSampleData({ dev, branch }: SampleDataPolicyInput): boolean {
  if (dev) return true
  const name = branch?.trim() ?? ''
  return name !== '' && name !== PRODUCTION_BRANCH
}
