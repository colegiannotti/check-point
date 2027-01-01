import { routeHash } from '../../logic'
import { ChevronIcon } from './ChevronIcon'

// Home's row for the weekly check-in (P2.22): one is due, or one is half typed
// and not saved, which gets the purple edge of the other unsaved lines.
export function WeeklyRow({ state }: { state: 'due' | 'unsaved' }) {
  return (
    <a className={state === 'due' ? 'unsaved-note forgotten-row' : 'unsaved-note'} href={routeHash({ screen: 'weekly' })}>
      <span className="dash-label">
        {state === 'due' ? 'Weekly check-in' : 'Unsaved weekly check-in'}
        <ChevronIcon />
      </span>
      <span>{state === 'due' ? 'How far did your games get?' : 'Finish it and tap Done.'}</span>
    </a>
  )
}
