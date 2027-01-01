type Props = {
  label: string
  hint: string
  on: boolean
  onChange: (on: boolean) => void
}

/** An on/off row: the whole row is the button. */
export function Switch({ label, hint, on, onChange }: Props) {
  return (
    <button type="button" role="switch" aria-checked={on} className="game-menu-switch" onClick={() => onChange(!on)}>
      <span>
        {label}
        <span className="game-menu-hint">{hint}</span>
      </span>
      <span className="switch" aria-hidden="true" />
    </button>
  )
}

/** The same on Add Game, Edit game and the game's page. */
export function EndlessSwitch({ on, onChange }: Pick<Props, 'on' | 'onChange'>) {
  return <Switch label="Endless" hint="A game with no ending, like Balatro" on={on} onChange={onChange} />
}
