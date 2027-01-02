import type { Route, Screen } from '../logic'
import { AchievementsScreen } from './screens/AchievementsScreen'
import { AddGameScreen } from './screens/AddGameScreen'
import { AddClockScreen, EditClockScreen } from './screens/ClockTimeScreen'
import { CheckpointScreen } from './screens/CheckpointScreen'
import { EditEntryScreen } from './screens/EditEntryScreen'
import { EditGameScreen } from './screens/EditGameScreen'
import { EntryScreen } from './screens/EntryScreen'
import { GameDetailScreen } from './screens/GameDetailScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { HomeScreen } from './screens/HomeScreen'
import { LibraryScreen } from './screens/LibraryScreen'
import { NotesScreen } from './screens/NotesScreen'
import { SessionScreen } from './screens/SessionScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { StartClockScreen } from './screens/StartClockScreen'
import { StopScreen } from './screens/StopScreen'
import { WeeklyScreen } from './screens/WeeklyScreen'
import { startNavigation } from './navigation'
import { SessionWatch } from './SessionWatch'
import { ToastProvider } from './toast'
import { useRoute } from './useRoute'
import './theme.css'

// One component per screen. The Record type makes a new screen in
// src/logic/routes.ts a compile error here until it has a component.
const SCREEN_COMPONENTS: Record<Screen, () => React.JSX.Element> = {
  home: HomeScreen,
  library: LibraryScreen,
  entry: EntryScreen,
  settings: SettingsScreen,
  achievements: AchievementsScreen,
  weekly: WeeklyScreen,
}

function renderScreen(route: Route) {
  // key: a different entry starts a fresh form instead of reusing the old one's text.
  if (route.screen === 'editEntry') return <EditEntryScreen key={route.entryId} entryId={route.entryId} />
  if (route.screen === 'startClock') return <StartClockScreen key={route.sessionId} sessionId={route.sessionId} />
  if (route.screen === 'stop') return <StopScreen key={route.sessionId} sessionId={route.sessionId} />
  if (route.screen === 'checkpoint') return <CheckpointScreen key={route.playthroughId} playthroughId={route.playthroughId} />
  if (route.screen === 'addGame') return <AddGameScreen stage={route.stage} />
  if (route.screen === 'game') return <GameDetailScreen key={route.gameId} gameId={route.gameId} />
  if (route.screen === 'editGame') return <EditGameScreen key={route.gameId} gameId={route.gameId} />
  if (route.screen === 'notes') return <NotesScreen gameId={route.gameId} />
  if (route.screen === 'history') return <HistoryScreen gameId={route.gameId} />
  if (route.screen === 'session') return <SessionScreen key={route.sessionId} sessionId={route.sessionId} />
  if (route.screen === 'editClock') return <EditClockScreen key={route.readingId} readingId={route.readingId} />
  if (route.screen === 'addClock') return <AddClockScreen key={route.playthroughId} playthroughId={route.playthroughId} />
  const ScreenComponent = SCREEN_COMPONENTS[route.screen]
  return <ScreenComponent />
}

// Before the first tap, so every step in the history is counted.
startNavigation()

function App() {
  const route = useRoute()
  const writing = ['entry', 'editEntry', 'addGame', 'editGame', 'addClock', 'editClock', 'startClock', 'stop', 'checkpoint', 'weekly'].includes(route.screen)
  return (
    <ToastProvider>
      <SessionWatch quiet={writing}>{renderScreen(route)}</SessionWatch>
    </ToastProvider>
  )
}

export default App
