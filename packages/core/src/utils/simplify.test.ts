import { describe, expect, it } from 'vitest'
import { simplify } from './simplify'

describe('simplify', () => {
  it('returns points unchanged when length is 2 or fewer', () => {
    const empty = simplify([], 1)
    const single = simplify([
      { x: 1, y: 2 },
    ], 1)
    const pair = simplify([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ], 1)

    expect(empty).toEqual([])
    expect(single).toEqual([
      { x: 1, y: 2 },
    ])
    expect(pair).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ])
  })

  it('removes collinear intermediate points', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 5, y: 5 },
      { x: 10, y: 10 },
      { x: 15, y: 15 },
      { x: 20, y: 20 },
    ]

    expect(simplify(points, 1, true)).toEqual([
      { x: 0, y: 0 },
      { x: 20, y: 20 },
    ])
  })

  it('preserves corners above tolerance', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 20, y: 10 },
    ]

    expect(simplify(points, 1, false)).toEqual(points)
  })
})
