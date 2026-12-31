import { routeHash, type HomeEmptyState, type Id } from '../../logic'
import { CoverArt } from './CoverArt'

type Props = {
  /** What homeEmptyState() in src/logic picked: the top up-next game, or "add a game". */
  state: HomeEmptyState
  onStartPlaying: (gameId: Id) => void
  /** True while Start playing is saving: the button locks so a double tap can't run it twice. */
  busy?: boolean
  /** Why Start playing failed, if it did. */
  error?: string | null
}

// Home's top half when no game is current (SPEC "Home screen detail", empty
// state). Display only: HomeScreen decides what to show and does the saving.
export function EmptyHomeCard({ state, onStartPlaying, busy = false, error = null }: Props) {
  if (state.kind === 'addGame') {
    return (
      <section className="hero-card" aria-label="Nothing queued">
        <div className="hero-body">
          <p className="eyebrow">Nothing queued</p>
          <h2 className="hero-title">What's next?</h2>
          <p className="muted">Add a game to your up-next queue and start it from here.</p>
          <a className="btn-primary empty-action" href={routeHash({ screen: 'addGame', stage: 'upNext' })}>
            Add a game
          </a>
        </div>
      </section>
    )
  }

  return (
    <section className="hero-card" aria-label="Up next">
      <CoverArt title={state.title} url={state.coverArtUrl} />
      <div className="hero-body">
        <p className="eyebrow">Up next</p>
        <h2 className="hero-title">{state.title}</h2>
        <button
          type="button"
          className="btn-primary empty-action"
          disabled={busy}
          onClick={() => onStartPlaying(state.gameId)}
        >
          Start playing
        </button>
        {error !== null && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  )
}
