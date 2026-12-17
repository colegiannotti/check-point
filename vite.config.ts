import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { shouldSeedSampleData } from './src/logic/sampleDataPolicy.ts'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react()],
  define: {
    // Seed sample data on start? Decided here, at build time, and baked into the
    // bundle as true/false (see src/logic/sampleDataPolicy.ts). Cloudflare's
    // builder sets WORKERS_CI_BRANCH: a PR branch (preview link) gets sample
    // data, main (the real app) never does. When false, the minifier drops the
    // seed call from the bundle.
    __SEED_SAMPLE_DATA__: JSON.stringify(
      shouldSeedSampleData({ dev: command === 'serve', branch: process.env.WORKERS_CI_BRANCH }),
    ),
  },
  test: {
    // Vitest blanks CSS files by default (even with ?raw). theme.test.ts reads
    // theme.css to check its colors, so let that one file through.
    css: { include: [/theme\.css/] },
  },
}))
