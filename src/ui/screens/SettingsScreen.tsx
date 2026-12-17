import { getAppData, resetSampleData } from '../../data'
import { Shell } from '../Shell'
import { SampleDataPanel } from './SampleDataPanel'
import './screens.css'

// Stub until P2.11 (Settings screen). In dev and PR previews it also has the
// Sample data buttons (P2.4); the real app's build drops them.
export function SettingsScreen() {
  return (
    <Shell title="Settings">
      <p className="muted">Settings screen coming in P2.11.</p>
      {__SEED_SAMPLE_DATA__ && (
        <SampleDataPanel
          reset={(variant) => resetSampleData(getAppData().db, { now: new Date().toISOString(), variant })}
        />
      )}
    </Shell>
  )
}
