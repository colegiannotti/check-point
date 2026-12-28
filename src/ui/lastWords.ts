/**
 * How long after a tap late words may still arrive from dictation. Leaving a
 * text box ends dictation, but iOS can deliver its last words just after that.
 * Too short to notice.
 */
export const LAST_WORDS_MS = 50
