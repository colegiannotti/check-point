// Asks the browser not to clear the journal when the phone runs low on space.
//
// iOS shows no question: it decides by itself, and being opened from the home
// screen counts in favor. It doesn't cover deleting the app or its data, so
// Export stays the real backup. Asking again is harmless.

export type StorageProtection = 'protected' | 'notProtected'

/** `storage` is undefined where the browser doesn't have it (old versions, plain http). */
export async function protectStorage(
  storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined = navigator.storage,
): Promise<StorageProtection> {
  try {
    if (storage !== undefined && ((await storage.persisted()) || (await storage.persist()))) return 'protected'
  } catch {
    // An old browser without these calls lands here too.
  }
  return 'notProtected'
}
