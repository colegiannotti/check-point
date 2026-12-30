// Constants that vite.config.ts `define` replaces at build time.

/** True in dev and in PR preview builds; false in the real app. See src/logic/sampleDataPolicy.ts. */
declare const __SEED_SAMPLE_DATA__: boolean

/** package.json "version", written into the export file. */
declare const __APP_VERSION__: string

/** Where the automatic backup goes, or null when it's switched off. See src/logic/autoBackupPolicy.ts. */
declare const __AUTO_BACKUP__: 'live' | 'preview' | null
