import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { getAppData, protectStorage, seedSampleData } from './data'
import { App, startAutoBackup, startOffline } from './ui'

// Sample data only in dev and PR previews (see vite.config.ts). The seed writes
// only into a completely empty database, and screens read through live
// queries, so they update by themselves once it lands. In the real app the
// flag is false, so the build drops this call and the sample set entirely.
if (__SEED_SAMPLE_DATA__) {
  void seedSampleData(getAppData().db, { now: new Date().toISOString() })
}

// Data safety (P2.12). Only a build has the service worker: in dev it would
// keep serving old code. Settings shows how both turned out.
void protectStorage()
if (import.meta.env.PROD) startOffline()
if (__AUTO_BACKUP__ !== null) startAutoBackup()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
