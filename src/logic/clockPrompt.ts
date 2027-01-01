// The in-game clock's two number boxes: hours and minutes are separate because
// the iPhone number pad has no ':'. Turning them into whole minutes and back.

/** What's typed in the two boxes. */
export interface ClockFields {
  hours: string
  minutes: string
}

export const EMPTY_CLOCK: Readonly<ClockFields> = { hours: '', minutes: '' }

export function isClockEmpty({ hours, minutes }: ClockFields): boolean {
  return hours.trim() === '' && minutes.trim() === ''
}

export function clockFields(totalMinutes: number): ClockFields {
  return {
    hours: String(Math.floor(totalMinutes / 60)),
    minutes: String(totalMinutes % 60).padStart(2, '0'),
  }
}

/** Clock reading for display, e.g. 1129 → "18:49". */
export function formatClock(totalMinutes: number): string {
  const { hours, minutes } = clockFields(totalMinutes)
  return `${hours}:${minutes}`
}

/**
 * The boxes as whole minutes, or null if they aren't a clock time: not plain
 * digits, minutes over 59, or both empty. One empty box counts as 0.
 */
export function parseClock({ hours, minutes }: ClockFields): number | null {
  const h = hours.trim()
  const m = minutes.trim()
  if (h === '' && m === '') return null
  if (!/^\d{0,5}$/.test(h) || !/^\d{0,2}$/.test(m) || Number(m) > 59) return null
  return Number(h) * 60 + Number(m)
}

/** The − / + buttons; never below 0:00. */
export function stepClock(totalMinutes: number, delta: number): number {
  return Math.max(0, totalMinutes + delta)
}

/** What to say under the boxes while they aren't a clock time; '' = nothing. */
export function clockNote(fields: ClockFields, optional: boolean): string {
  if (parseClock(fields) !== null) return ''
  if (Number(fields.minutes) > 59) return 'Minutes go from 0 to 59.'
  if (optional && fields.hours === '' && fields.minutes === '') return ''
  return 'Enter the hours and minutes.'
}
