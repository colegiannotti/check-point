// src/ui: screens and components (React). Reads and writes data only through
// src/data and calls src/logic for any rule; holds no app rules of its own and
// never imports Dexie directly.
// Enforced by the no-restricted-imports override in .oxlintrc.json.
//
// Other folders import from this file ('./ui'), not from the files behind it.
export { default as App } from './App.tsx'
export { startOffline } from './offline.ts'
export { startAutoBackup } from './autoBackup.ts'
