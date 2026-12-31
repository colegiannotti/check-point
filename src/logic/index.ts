// src/logic: the app's rules, as plain TypeScript functions.
// Rubric scoring, playtime estimation, session lifecycle, current-game rule,
// export/import format. No React, no Dexie, no browser APIs, no Date.now()
// (functions take the current time as a parameter), so everything here can be
// unit-tested in Node. May import from: nothing else in src/.
// Enforced by the no-restricted-imports override in .oxlintrc.json.
//
// Other folders import from this file ('../logic'), not from the files behind it.
export * from './types'
export * from './settings'
export * from './dates'
export * from './calendarDate'
export * from './addGame'
export * from './notes'
export * from './lastPlayed'
export * from './currentGame'
export * from './playtime'
export * from './sessions'
export * from './logEntries'
export * from './exportImport'
export * from './importFile'
export * from './backup'
export * from './routes'
export * from './themeColors'
export * from './sampleDataPolicy'
export * from './homeDashboard'
export * from './homeEmptyState'
export * from './stages'
export * from './library'
export * from './queueDrag'
export * from './quickActions'
export * from './entryForm'
export * from './entryEdit'
export * from './drafts'
export * from './clockPrompt'
export * from './clockRule'
export * from './liveSession'
export * from './sessionPrompt'
export * from './stopScreen'
export * from './lengthRule'
export * from './checkpoint'
export * from './autoBackupPolicy'
export * from './autoBackup'
