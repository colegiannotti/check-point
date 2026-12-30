import { useState } from 'react'
import { appOffline, type Offline } from '../offline'
import { useOffline } from '../useOffline'

// The row on Home when a new version of the app is ready (P2.12). A row and not
// a toast: a toast would push away "Saved · Undo". On Home only, so it never
// comes up while I'm writing. Ignoring it is fine: the new version also starts
// once the app has been fully closed.
export function UpdateRow({ offline = appOffline }: { offline?: Offline }) {
  const { updateReady } = useOffline(offline)
  const [reloading, setReloading] = useState(false)
  if (!updateReady) return null
  return (
    <div className="update-row">
      <span>New version ready</span>
      <button
        type="button"
        className="btn-secondary"
        disabled={reloading}
        onClick={() => {
          setReloading(true)
          offline.applyUpdate()
        }}
      >
        Reload
      </button>
    </div>
  )
}
