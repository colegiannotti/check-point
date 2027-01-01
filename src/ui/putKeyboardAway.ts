import type { KeyboardEvent } from 'react'

/** The keyboard's Done key puts it away. Sending the form would skip the fields below. */
export function putKeyboardAway(e: KeyboardEvent) {
  if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
    e.preventDefault()
    e.target.blur()
  }
}
