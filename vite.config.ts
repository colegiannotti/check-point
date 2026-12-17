import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // Vitest blanks CSS files by default (even with ?raw). theme.test.ts reads
    // theme.css to check its colors, so let that one file through.
    css: { include: [/theme\.css/] },
  },
})
