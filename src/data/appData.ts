// The app's own database and repos: one of each for the whole app.
//
// Created on first use rather than at import time, so importing src/data (in
// tests, or in Node) never opens a database by accident. Tests make their own
// CheckpointDB with a unique name instead of using this one.

import { CheckpointDB } from './db'
import { createRepos, type Repos } from './repo'

export interface AppData {
  db: CheckpointDB
  repos: Repos
}

let appData: AppData | undefined

/** The app database (named DB_NAME) and its repos. Same instance on every call. */
export function getAppData(): AppData {
  if (!appData) {
    const db = new CheckpointDB()
    appData = { db, repos: createRepos(db) }
  }
  return appData
}
