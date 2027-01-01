import type { LoggingStyle } from '../../logic'

/** How the ways to log read, in Settings and on a game's page. */
export const LOGGING_STYLE_TEXT: Record<LoggingStyle, { label: string; note: string }> = {
  startEnd: { label: 'Start and End', note: 'Tap Start when you play and End when you stop.' },
  onStop: { label: 'Only when I stop', note: 'One Checkpoint button for when you’ve stopped. No timer, and no questions about old sessions.' },
  weekly: { label: 'Once a week', note: 'One list of the games you’re playing. Type what each in-game clock says, and the app works out how much you played.' },
}

export const LOGGING_STYLE_OPTIONS = Object.entries(LOGGING_STYLE_TEXT).map(([style, { label }]) => (
  { value: style as LoggingStyle, label }
))
