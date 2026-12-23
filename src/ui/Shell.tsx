import type { ReactNode } from 'react'
import { routeHash } from '../logic'
import { goBack } from './navigation'
import './Shell.css'

type Props = {
  /** Sub-screens get a back arrow and their title; Home gets the app name and the gear. */
  title?: string
  /** A text button opposite the back arrow (Undo). */
  action?: { label: string; onClick: () => void; disabled?: boolean }
  children: ReactNode
  /** Stays at the bottom of the screen while the content scrolls (Home's quick actions). */
  bottomBar?: ReactNode
}

export function Shell({ title, action, children, bottomBar }: Props) {
  const isHome = title === undefined
  return (
    <div className="shell">
      <header className="shell-bar">
        {isHome ? (
          <span className="shell-brand">Checkpoint</span>
        ) : (
          <button type="button" className="shell-icon-btn" onClick={goBack} aria-label="Back">
            <BackIcon />
          </button>
        )}
        {!isHome && <h1 className="shell-title">{title}</h1>}
        {isHome ? (
          <a className="shell-icon-btn" href={routeHash({ screen: 'settings' })} aria-label="Settings">
            <GearIcon />
          </a>
        ) : action !== undefined ? (
          <button type="button" className="shell-action" onClick={action.onClick} disabled={action.disabled}>
            {action.label}
          </button>
        ) : (
          <span className="shell-icon-spacer" aria-hidden="true" />
        )}
      </header>
      <main className="shell-main">{children}</main>
      {bottomBar !== undefined && <div className="shell-bottom">{bottomBar}</div>}
    </div>
  )
}

function BackIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  )
}

function GearIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  )
}
