import { routeHash } from '../../logic'
import { Shell } from '../Shell'
import './screens.css'

// Placeholder until P2.3 (dashboard) and P2.5 (quick-action row). It exists to
// show the theme: one focal card, purple primary button, cyan accent.
export function HomeScreen() {
  return (
    <Shell>
      <section className="hero-card">
        <div className="hero-art" aria-hidden="true">
          <span className="hero-art-letter">C</span>
        </div>
        <div className="hero-body">
          <p className="eyebrow">Now playing</p>
          <h2 className="hero-title">Your current game</h2>
          <p className="muted">The dashboard arrives in the next tasks.</p>
        </div>
      </section>
      <a className="btn-primary" href={routeHash({ screen: 'entry' })}>
        New Entry
      </a>
    </Shell>
  )
}
