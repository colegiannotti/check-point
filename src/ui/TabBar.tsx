import { routeHash } from '../logic'

export type Tab = 'home' | 'library'

// The main screens, at the very bottom of each of them (P4a.2). Rankings and
// Releases join when those screens exist, so no tab leads nowhere.
export function TabBar({ current }: { current: Tab }) {
  return (
    <nav className="tab-bar" aria-label="Screens">
      <TabLink tab="home" label="Home" current={current}>
        <path d="M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z" />
      </TabLink>
      <TabLink tab="library" label="Library" current={current}>
        <path d="M5 4h4v16H5zM9 4h4v16H9zM14.5 5l3.8-1 3.2 15-3.8 1z" />
      </TabLink>
    </nav>
  )
}

type LinkProps = { tab: Tab; label: string; current: Tab; children: React.ReactNode }

function TabLink({ tab, label, current, children }: LinkProps) {
  return (
    <a className="tab" href={routeHash({ screen: tab })} aria-current={tab === current ? 'page' : undefined}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {children}
      </svg>
      {label}
    </a>
  )
}
