import { useEffect, useState } from 'react'
import { protectStorage, type StorageProtection } from '../../data'
import { appOffline, type Offline, type OfflineState } from '../offline'
import { useOffline } from '../useOffline'

const COPY_TEXT: Record<OfflineState['copy'], string> = {
  off: 'Not here',
  gettingReady: 'Getting ready…',
  ready: 'Yes',
  missing: 'Not yet',
}

type Props = {
  offline?: Offline
  protect?: () => Promise<StorageProtection>
}

// Settings → This device (P2.12): shows that both safety nets are up, because
// neither can be seen otherwise. A line of advice only when one isn't.
export function DeviceSection({ offline = appOffline, protect = protectStorage }: Props) {
  const { copy } = useOffline(offline)
  const [protection, setProtection] = useState<StorageProtection | null>(null)
  useEffect(() => {
    let left = false
    void protect().then((answer) => {
      if (!left) setProtection(answer)
    })
    return () => {
      left = true
    }
  }, [protect])

  return (
    <section className="settings-section" aria-label="This device">
      <h2 className="settings-heading">This device</h2>
      <dl className="device-status">
        <dt>Works offline</dt>
        <dd>{COPY_TEXT[copy]}</dd>
        <dt>Storage protected</dt>
        <dd>{protection === null ? '…' : protection === 'protected' ? 'Yes' : 'No'}</dd>
      </dl>
      {copy === 'missing' && (
        <p className="muted settings-note">Open the app with internet once, and it will work without from then on.</p>
      )}
      {protection === 'notProtected' && (
        <p className="muted settings-note">
          This device may clear the journal if it runs out of space, so keep a backup somewhere else.
        </p>
      )}
    </section>
  )
}
