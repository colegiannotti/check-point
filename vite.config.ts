import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { offline } from './offline/plugin.ts'
import { AUTO_BACKUP_ON, autoBackupTarget } from './src/logic/autoBackupPolicy.ts'
import { shouldSeedSampleData } from './src/logic/sampleDataPolicy.ts'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react(), offline()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    // Seed sample data on start? Decided here, at build time, and baked into the
    // bundle as true/false (see src/logic/sampleDataPolicy.ts). Cloudflare's
    // builder sets WORKERS_CI_BRANCH: a PR branch (preview link) gets sample
    // data, main (the real app) never does. When false, the minifier drops the
    // seed call from the bundle.
    __SEED_SAMPLE_DATA__: JSON.stringify(
      shouldSeedSampleData({ dev: command === 'serve', branch: process.env.WORKERS_CI_BRANCH }),
    ),
    // Automatic backup (P2.21): 'live', 'preview', or null when it's switched off.
    // With null the minifier drops the feature. The switch is in autoBackupPolicy.ts.
    __AUTO_BACKUP__: JSON.stringify(
      autoBackupTarget({ on: AUTO_BACKUP_ON, dev: command === 'serve', branch: process.env.WORKERS_CI_BRANCH }),
    ),
  },
  test: {
    // Vitest blanks CSS files by default (even with ?raw). theme.test.ts and
    // shellCss.test.ts read these two files, so let them through.
    css: { include: [/theme\.css/, /Shell\.css/] },
  },
}))
