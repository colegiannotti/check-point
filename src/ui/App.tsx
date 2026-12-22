import type { Route, Screen } from '../logic'
import { AchievementsScreen } from './screens/AchievementsScreen'
import { AddGameScreen } from './screens/AddGameScreen'
import { EditEntryScreen } from './screens/EditEntryScreen'
import { EndSessionScreen } from './screens/EndSessionScreen'
import { EntryScreen } from './screens/EntryScreen'
import { HomeScreen } from './screens/HomeScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { StartSessionScreen } from './screens/StartSessionScreen'
import { ToastProvider } from './toast'
import { useRoute } from './useRoute'
import './theme.css'

// One component per screen. The Record type makes a new screen in
// src/logic/routes.ts a compile error here until it has a component.
const SCREEN_COMPONENTS: Record<Screen, () => React.JSX.Element> = {
  home: HomeScreen,
  entry: EntryScreen,
  settings: SettingsScreen,
  addGame: AddGameScreen,
  achievements: AchievementsScreen,
  startSession: StartSessionScreen,
  endSession: EndSessionScreen,
}

function renderScreen(route: Route) {
  // key: a different entry starts a fresh form instead of reusing the old one's text.
  if (route.screen === 'editEntry') return <EditEntryScreen key={route.entryId} entryId={route.entryId} />
  const ScreenComponent = SCREEN_COMPONENTS[route.screen]
  return <ScreenComponent />
}

function App() {
  const route = useRoute()
  return <ToastProvider>{renderScreen(route)}</ToastProvider>
}

export default App
