import { useState } from 'react'
import { getAppData, resetSampleData } from '../../data'
import { importTitle } from '../../logic'
import { appAutoBackup } from '../autoBackup'
import { Sheet } from '../Sheet'
import { Shell } from '../Shell'
import { AutoBackupSection } from './AutoBackupSection'
import { BackupSection, type PickedBackup } from './BackupSection'
import { DeviceSection } from './DeviceSection'
import { ImportCard } from './ImportCard'
import { LoggingStyleSection } from './LoggingStyleSection'
import { SampleDataPanel } from './SampleDataPanel'
import { SessionLimitSection } from './SessionLimitSection'
import './screens.css'

// Settings (P2.11): how I log (P2.19), the session limit, automatic backup (P2.21),
// export and import, and whether this device keeps the app and the journal safe (P2.12). In dev and PR
// previews it also has the Sample data buttons (P2.4); the real app's build
// drops them.
export function SettingsScreen() {
  const [picked, setPicked] = useState<PickedBackup | null>(null)
  return (
    <>
      <div className="screen-layer" inert={picked !== null}>
        <Shell title="Settings">
          <div className="settings">
            <LoggingStyleSection />
            <SessionLimitSection />
            {appAutoBackup !== null && <AutoBackupSection backup={appAutoBackup} />}
            <BackupSection onPicked={setPicked} />
            <DeviceSection />
            {__SEED_SAMPLE_DATA__ && (
              <SampleDataPanel
                reset={(variant) => resetSampleData(getAppData().db, { now: new Date().toISOString(), variant })}
              />
            )}
          </div>
        </Shell>
      </div>
      {picked !== null && (
        <Sheet label={importTitle(picked.onPhone)}>
          <ImportCard picked={picked} onClose={() => setPicked(null)} />
        </Sheet>
      )}
    </>
  )
}
