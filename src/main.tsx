import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { getAppData, seedSampleData } from './data'
import { App } from './ui'

// Sample data only in dev and PR previews (see vite.config.ts). The seed writes
// only into a completely empty database, and screens read through live
// queries, so they update by themselves once it lands. In the real app the
// flag is false, so the build drops this call and the sample set entirely.
if (__SEED_SAMPLE_DATA__) {
  void seedSampleData(getAppData().db, { now: new Date().toISOString() })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
