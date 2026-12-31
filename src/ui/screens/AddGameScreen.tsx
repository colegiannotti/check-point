import { useState } from 'react'
import { getAppData, SameTitleError } from '../../data'
import {
  addGameInput,
  emptyAddGame,
  gameTitleProblem,
  knownPlatforms,
  nextAddGameDraft,
  routeHash,
  stageLabel,
  type AddGameDraft,
  type Id,
  type Route,
} from '../../logic'
import { goBack } from '../navigation'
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

  const form = draft ?? emptyAddGame(stage)
  const sameTitle = doubt !== null && doubt.title === form.title.trim() ? doubt.text : null

  function change(changes: Partial<AddGameDraft>) {
    setError(null)
    drafts.setAddGame(nextAddGameDraft(drafts.getAddGame() ?? emptyAddGame(stage), changes, stage))
  }

  async function save(title: string) {
    change({ title }) // the last dictated words may not be in the draft yet
    const typed = { ...(drafts.getAddGame() ?? emptyAddGame(stage)) }
    const read = addGameInput(typed, platforms ?? [])
    if ('problem' in read) {
      setError(read.problem)
      return
    }
    setBusy(true)
    try {
      const { gameId } = await repos.games.add(read.input, { confirmed: doubt?.title === read.input.title })
      drafts.setAddGame(null)
      showToast({
        message: `Added to ${stageLabel(read.input)}`,
        actionLabel: 'Undo',
        onAction: () => void undo(gameId, typed),
      })
      goBack()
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

  // Runs from the toast, after this screen has gone: opens it again as it was.
  async function undo(gameId: Id, typed: AddGameDraft) {
    try {
      await repos.games.undoAdd(gameId)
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
        onSave={(title) => {
          if (!guard.isStray()) void save(title)
        }}
        canSave={gameTitleProblem(form.title) === null}
        sameTitle={sameTitle}
        busy={busy}
        error={error ?? draftWarning}
      />
    </Shell>
  )
}
