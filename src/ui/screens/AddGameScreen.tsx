import { useState } from 'react'
import { getAppData, SameTitleError, type AddedGame } from '../../data'
import {
  addGameInput,
  emptyAddGame,
  gameTitleProblem,
  knownPlatforms,
  nextAddGameDraft,
  routeHash,
  stageLabel,
  type AddGameDraft,
  type NewGameInput,
  type Route,
} from '../../logic'
import { goBack } from '../navigation'
import { pageScroller } from '../pageScroller'
import { Shell } from '../Shell'
import { useAddGameDraft, useDraftWarning } from '../useDrafts'
import { useLiveData } from '../useLiveData'
import { useTapGuard } from '../useTapGuard'
import { useToast } from '../useToast'
import { AddGameForm } from './AddGameForm'
import './screens.css'

type Props = { stage: Extract<Route, { screen: 'addGame' }>['stage'] }

// Adding a game by hand (P4a.4). What's typed is a draft until it's saved, so I
// can leave to look something up. `stage` is the one the empty form starts on.
// After a game I already played, the emptied form stays for the next one (P4a.11).
export function AddGameScreen({ stage }: Props) {
  const { repos, drafts } = getAppData()
  const showToast = useToast()
  const guard = useTapGuard(false)
  const draft = useAddGameDraft()
  const draftWarning = useDraftWarning()
  const platforms = useLiveData(
    async () => knownPlatforms(await repos.games.list(), await repos.playthroughs.list()),
    [repos],
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The title a doubt was shown for: another title gets its own.
  const [doubt, setDoubt] = useState<{ title: string; text: string } | null>(null)

  // The empty form. After "Already played" it stays on that, until I leave.
  const [start, setStart] = useState(() => emptyAddGame(stage))

  const form = draft ?? start
  const sameTitle = doubt !== null && doubt.title === form.title.trim() ? doubt.text : null

  function change(changes: Partial<AddGameDraft>) {
    setError(null)
    drafts.setAddGame(nextAddGameDraft(drafts.getAddGame() ?? start, changes, start))
  }

  async function save({ title, review }: { title: string; review: string | null }) {
    // The last dictated words may not be in the draft yet.
    change({ title, ...(review !== null && { past: { ...(drafts.getAddGame() ?? start).past, review } }) })
    const typed = { ...(drafts.getAddGame() ?? start) }
    const read = addGameInput(typed, platforms ?? [], new Date().toISOString())
    if ('problem' in read) {
      setError(read.problem)
      return
    }
    setBusy(true)
    try {
      const added = await repos.games.add(read.input, { confirmed: doubt?.title === read.input.title })
      drafts.setAddGame(null)
      const again = typed.stage === 'alreadyPlayed'
      showToast({
        message: addedText(read.input, again),
        actionLabel: 'Undo',
        onAction: () => void undo(added, typed),
      })
      if (!again) {
        goBack()
        return
      }
      setStart(emptyAddGame('alreadyPlayed'))
      setDoubt(null)
      setBusy(false)
      guard.arm() // the same button is there for the next game
      pageScroller().scrollTop = 0
    } catch (failure) {
      if (failure instanceof SameTitleError) {
        setDoubt({ title: read.input.title, text: failure.message })
        guard.arm() // Add game turns into Add anyway
      } else {
        setError(`Couldn't add it: ${(failure as Error).message}`)
      }
      setBusy(false)
    }
  }

  // Runs from the toast, usually after this screen has gone: opens it again as it was.
  async function undo(added: AddedGame, typed: AddGameDraft) {
    try {
      await repos.games.undoAdd(added.gameId, added)
      drafts.setAddGame(drafts.getAddGame() ?? typed) // a game I've begun to type since stays
      window.location.hash = routeHash({ screen: 'addGame', stage })
    } catch (failure) {
      showToast({ message: `Couldn't undo: ${(failure as Error).message}` })
    }
  }

  function clear() {
    if (draft === null) return
    setError(null)
    drafts.setAddGame(null)
    showToast({
      message: 'Cleared',
      actionLabel: 'Undo',
      onAction: () => drafts.setAddGame(drafts.getAddGame() ?? draft),
    })
  }

  return (
    <Shell title="Add Game" action={draft === null || busy ? undefined : { label: 'Clear', onClick: clear }}>
      <AddGameForm
        form={form}
        platforms={platforms ?? []}
        onChange={change}
        onSave={(last) => {
          if (!guard.isStray()) void save(last)
        }}
        canSave={gameTitleProblem(form.title) === null}
        sameTitle={sameTitle}
        busy={busy}
        error={error ?? draftWarning}
      />
    </Shell>
  )
}

/** Names the game when the form stays: then its title isn't on the screen any more. */
function addedText(input: NewGameInput, named: boolean): string {
  return `Added ${named ? `${input.title} ` : ''}to ${stageLabel({ stage: input.stage, endless: input.endless })}`
}
