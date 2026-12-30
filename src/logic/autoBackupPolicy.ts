// Which builds back up by themselves (P2.21). Decided at build time, like the
// sample data: vite.config.ts bakes the answer into the bundle.

import { PRODUCTION_BRANCH } from './sampleDataPolicy.ts'

/**
 * The one switch. The app has only me as a user, so it's on in the real app
 * too. Set it to false before anyone else uses Checkpoint: the build then drops
 * the whole feature. To delete it for good: SPEC.md, Data safety, lists the files.
 */
export const AUTO_BACKUP_ON = true

/** live = the real app. preview = everything else, kept in a folder of its own. */
export type AutoBackupTarget = 'live' | 'preview'

export interface AutoBackupPolicyInput {
  on: boolean
  /** True in the dev server (Vite's `serve` command). */
  dev: boolean
  /** Git branch being built, from Cloudflare's WORKERS_CI_BRANCH. Unset outside Cloudflare. */
  branch?: string
}

export function autoBackupTarget({ on, dev, branch }: AutoBackupPolicyInput): AutoBackupTarget | null {
  if (!on) return null
  return !dev && branch?.trim() === PRODUCTION_BRANCH ? 'live' : 'preview'
}
