import { describe, expect, it } from 'vitest'
import { dragTo, dropAt, edgeScrollSpeed, type Slot } from './queueDrag'

/** Rows under each other from y = 100, with these heights. */
function rows(...heights: number[]): Slot[] {
  let top = 100
  return heights.map((height) => {
    const slot = { top, height }
    top += height
    return slot
  })
}

describe('dragTo', () => {
  const four = rows(60, 60, 60, 60)

  it('stays in place until the row covers half of a neighbor', () => {
    expect(dragTo(four, 1, 29)).toEqual({ to: 1, offsets: [0, 29, 0, 0] })
    expect(dragTo(four, 1, -29)).toEqual({ to: 1, offsets: [0, -29, 0, 0] })
  })

  it('moves down past every row it half covers, and those rows move up', () => {
    expect(dragTo(four, 0, 31)).toEqual({ to: 1, offsets: [31, -60, 0, 0] })
    expect(dragTo(four, 0, 100)).toEqual({ to: 2, offsets: [100, -60, -60, 0] })
  })

  it('moves up past every row it half covers, and those rows move down', () => {
    expect(dragTo(four, 3, -100)).toEqual({ to: 1, offsets: [0, 60, 60, -100] })
  })

  it('never leaves the list', () => {
    expect(dragTo(four, 2, 900)).toEqual({ to: 3, offsets: [0, 0, 60, -60] })
    expect(dragTo(four, 2, -900)).toEqual({ to: 0, offsets: [60, 60, -120, 0] })
  })

  it('handles rows of different heights (a long title wraps)', () => {
    // A 60 px row over a 100 px one: half of that is 50, and it gives way by 60.
    expect(dragTo(rows(60, 100), 0, 49).to).toBe(0)
    expect(dragTo(rows(60, 100), 0, 51)).toEqual({ to: 1, offsets: [51, -60] })
    expect(dragTo(rows(100, 60), 0, 900)).toEqual({ to: 1, offsets: [60, -100] })
  })

})

describe('dropAt', () => {
  it('rests the row between its new neighbors', () => {
    expect(dropAt(rows(60, 100, 40), 0, 2)).toEqual([140, -60, -60])
    expect(dropAt(rows(60, 100, 40), 2, 0)).toEqual([40, 40, -160])
    expect(dropAt(rows(60, 60, 60, 60), 1, 1)).toEqual([0, 0, 0, 0])
  })
})

describe('edgeScrollSpeed', () => {
  const screen = { top: 0, bottom: 700 }
  const long = { top: -500, bottom: 1500 }

  it('is still in the middle of the screen', () => {
    expect(edgeScrollSpeed(350, screen, long)).toBe(0)
    expect(edgeScrollSpeed(620, screen, long)).toBe(0)
  })

  it('scrolls faster the closer the finger is to an edge, up to a limit', () => {
    const near = edgeScrollSpeed(640, screen, long)
    const nearer = edgeScrollSpeed(690, screen, long)
    expect(near).toBeGreaterThan(0)
    expect(nearer).toBeGreaterThan(near)
    expect(edgeScrollSpeed(900, screen, long)).toBe(edgeScrollSpeed(700, screen, long))
    expect(edgeScrollSpeed(10, screen, long)).toBe(-nearer)
  })

  it('stops once that end of the list is on screen', () => {
    expect(edgeScrollSpeed(690, screen, { top: -500, bottom: 690 })).toBe(0)
    expect(edgeScrollSpeed(10, screen, { top: 20, bottom: 1500 })).toBe(0)
  })
})
