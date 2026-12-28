// Opens the question about a session put off with Later (P2.17). Home's row
// calls it; SessionWatch, above every screen, shows the pop-up. Kept in memory
// only, so after a reload the row is back instead of the pop-up.

import { createContext, useContext } from 'react'
import type { Id } from '../logic'

export type OpenWaitingSession = (sessionId: Id) => void

/** Outside SessionWatch (a screen rendered alone in a test) opening does nothing. */
export const WaitingSessionContext = createContext<OpenWaitingSession>(() => {})

export const useOpenWaitingSession = () => useContext(WaitingSessionContext)
