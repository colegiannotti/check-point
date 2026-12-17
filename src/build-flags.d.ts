// Constants that vite.config.ts `define` replaces at build time.

/** True in dev and in PR preview builds; false in the real app. See src/logic/sampleDataPolicy.ts. */
declare const __SEED_SAMPLE_DATA__: boolean
