import type { Screen } from '../logic'
import { AchievementsScreen } from './screens/AchievementsScreen'
import { AddGameScreen } from './screens/AddGameScreen'
import { EntryScreen } from './screens/EntryScreen'
import { HomeScreen } from './screens/HomeScreen'
import { SettingsScreen } from './screens/SettingsScreen'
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
}

function App() {
  const { screen } = useRoute()
  const ScreenComponent = SCREEN_COMPONENTS[screen]
  return (
    <ToastProvider>
      <ScreenComponent />
    </ToastProvider>
  )
}

export default App
