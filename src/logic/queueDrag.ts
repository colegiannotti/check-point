// The geometry of dragging a row in the Up next list (P4a.3): which place the
// dragged row is over, how far every row is drawn from its own place, and when
// the page scrolls. Plain numbers in px; the screen measures and draws.
// What a new place does to the saved queue is planPlaceInQueue in stages.ts.

/** Where a row is before the drag. Measured once, so it stays true while rows slide around. */
export interface Slot {
  top: number
  height: number
}

const bottomOf = (slot: Slot) => slot.top + slot.height
const middleOf = (slot: Slot) => slot.top + slot.height / 2

/**
 * The row at `from` was dragged `distance` px (down is positive). `to` is the
 * place it would take now: past every row it covers at least half of.
 * `offsets` moves each row on screen; the dragged one stays within the list.
 */
export function dragTo(slots: readonly Slot[], from: number, distance: number): { to: number; offsets: number[] } {
  const row = slots[from]
  const highest = slots[0].top - row.top
  const lowest = bottomOf(slots[slots.length - 1]) - bottomOf(row)
  const moved = Math.min(Math.max(distance, highest), lowest)

  let to = from
  while (to < slots.length - 1 && bottomOf(row) + moved > middleOf(slots[to + 1])) to++
  while (to > 0 && row.top + moved < middleOf(slots[to - 1])) to--

  return { to, offsets: offsetsAt(slots, from, to, moved) }
}

/** The offsets once the row is let go at `to`: exactly where the reordered list will draw every row. */
export function dropAt(slots: readonly Slot[], from: number, to: number): number[] {
  const rest = to > from ? bottomOf(slots[to]) - bottomOf(slots[from]) : slots[to].top - slots[from].top
  return offsetsAt(slots, from, to, rest)
}

/** The rows between the old and the new place give way by the dragged row's height. */
function offsetsAt(slots: readonly Slot[], from: number, to: number, moved: number): number[] {
  const gap = slots[from].height
  return slots.map((_, i) => {
    if (i === from) return moved
    if (i > from && i <= to) return -gap
    if (i < from && i >= to) return gap
    return 0
  })
}

const EDGE_PX = 72
const SLOWEST = 120
const FASTEST = 720

/**
 * How fast the page scrolls while a finger at `y` drags, in px per second (down
 * is positive). `screen` is the visible part of the page, `list` the whole list,
 * both measured like `y`. 0 when the list has nothing more to show on that side.
 */
export function edgeScrollSpeed(
  y: number,
  screen: { top: number; bottom: number },
  list: { top: number; bottom: number },
): number {
  const speed = (distanceToEdge: number) => {
    const closeness = Math.min(Math.max(1 - distanceToEdge / EDGE_PX, 0), 1)
    return closeness === 0 ? 0 : SLOWEST + (FASTEST - SLOWEST) * closeness
  }
  if (list.bottom > screen.bottom && y > screen.bottom - EDGE_PX) return speed(screen.bottom - y)
  if (list.top < screen.top && y < screen.top + EDGE_PX) return -speed(y - screen.top)
  return 0
}
