import { routeHash, type HistoryRow } from '../../logic'
import { ChevronIcon } from './ChevronIcon'

/** Sessions and clock times (P4a.6). Each row opens the one it's about. */
export function HistoryRows({ rows }: { rows: readonly HistoryRow[] }) {
  return (
    <ul className="history-list">
      {rows.map((row) => (
        <li key={row.id}>
          <a className="history-row" href={routeHash(row.route)}>
            <span className="history-main">
              <span className="dash-label">{row.label}</span>
              <span className="history-values">
                <span>{row.text}</span>
                {row.clock !== null && <span className="history-clock">{row.clock}</span>}
              </span>
            </span>
            <ChevronIcon />
          </a>
        </li>
      ))}
    </ul>
  )
}
