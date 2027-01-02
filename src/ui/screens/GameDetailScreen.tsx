import { useLayoutEffect, useState } from 'react'
import { getAppData } from '../../data'
import { gameDetail, openSessions, playHistory, routeHash, type Id, type LifecycleStage, type Resume } from '../../logic'
import { startNavigation } from '../navigation'
import { Sheet } from '../Sheet'
import { Shell } from '../Shell'
import { useLiveData } from '../useLiveData'
import { useMinuteNow } from '../useMinuteNow'
import { usePin } from '../usePin'
import { useTapGuard } from '../useTapGuard'
import { useToast, useUndoToast } from '../useToast'
import { GameDetailCard } from './GameDetailCard'
import { loadHomeRecords } from './loadHomeRecords'
import { MoveMenu } from './MoveMenu'
import { ResumeQuestion } from './ResumeQuestion'
import './screens.css'

// One game's page (P4a.5), opened by tapping it in the Library or its title on
// Home. Moving it to another stage asks in a pop-up; the switches and the
// logging choice save at once.
export function GameDetailScreen({ gameId }: { gameId: Id }) {
  const { repos } = getAppData()
  const data = useLiveData(async () => ({ records: await loadHomeRecords(repos), readAt: new Date().toISOString() }), [repos])
  // While a session runs, the playtime counts up.
  const minuteNow = useMinuteNow(data ? (openSessions(data.records.sessions)[0]?.startedAt ?? null) : null)
  const now = data && data.readAt > minuteNow ? data.readAt : minuteNow
  const detail = data && gameDetail(gameId, data.records, now)
  const history = data && playHistory(gameId, data.records, now)

  const [asking, setAsking] = useState<'stage' | 'resume' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const showToast = useToast()
  const showUndo = useUndoToast()
  const setPin = usePin()
  // The page opens under my finger, and so does what's below a pop-up that
  // closes: the second tap of a double tap would flip a switch here.
  const guard = useTapGuard()

  // Back from Edit game or the play history, the page is where I left it.
  const loaded = data !== undefined
  useLayoutEffect(() => {
    if (loaded) startNavigation().restoreScroll()
  }, [loaded])

  function ask(next: typeof asking) {
    setError(null)
    if (next === null) guard.arm()
    setAsking(next)
  }

  async function move(to: LifecycleStage, label: string, resume?: Resume) {
    setBusy(true)
    setError(null)
    try {
      const moved = await repos.games.moveTo(gameId, to, resume)
      ask(null)
      showUndo(`Moved to ${label}${moved.endedSession === null ? '' : ', session ended'}`, () => repos.games.undoMove(moved))
    } catch (failure) {
      setError(`Couldn't move it: ${(failure as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const save = (action: Promise<unknown>) =>
    void action.catch((failure: unknown) => showToast({ message: `Couldn't save that: ${(failure as Error).message}` }))

  const sheetOpen = asking !== null && !!detail
  return (
    <>
      <div
        className="screen-layer"
        inert={sheetOpen}
        onClickCapture={(e) => {
          if (!guard.isStray()) return
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        <Shell title="Game">
          {detail === undefined || history === undefined ? (
            <p className="muted">Loading…</p>
          ) : detail === null || history === null ? (
            <div className="settings-section">
              <p>This game was deleted or doesn't exist.</p>
              <a className="btn-secondary btn-link" href={routeHash({ screen: 'library' })}>
                Back to Library
              </a>
            </div>
          ) : (
            <GameDetailCard
              detail={detail}
              onStage={() => ask('stage')}
              onEndless={(endless) => save(repos.games.update(gameId, { endless }))}
              onPin={(pin) => save(setPin(pin ? gameId : null))}
              onLogging={(loggingStyle) => save(repos.games.update(gameId, { loggingStyle }))}
              history={history}
              onLeave={() => startNavigation().keepScroll()}
            />
          )}
        </Shell>
      </div>
      {sheetOpen && (
        <Sheet key={asking} label={asking === 'resume' ? 'Continue your old save?' : 'Move to'} onClose={() => ask(null)}>
          {asking === 'resume' ? (
            <ResumeQuestion
              title={detail.title}
              onAnswer={(resume) => void move('playing', 'Playing', resume)}
              onCancel={() => ask(null)}
              busy={busy}
              error={error}
            />
          ) : (
            <MoveMenu
              title={detail.title}
              moves={detail.moves}
              onMove={(to, asks) => {
                if (asks) ask('resume')
                else void move(to, detail.moves.find((m) => m.to === to)!.label)
              }}
              onClose={() => ask(null)}
              busy={busy}
              error={error}
            />
          )}
        </Sheet>
      )}
    </>
  )
}
