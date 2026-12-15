import { describe, expect, it } from 'vitest'
import { DrawModel } from './draw'
import { StylusModel } from './stylus'

describe('draw and stylus geometry', () => {
  it('computes line length and angle', () => {
    const result = DrawModel.line({ x: 0, y: 0 }, { x: 3, y: 4 })
    expect(result.length).toBe(5)
    expect(result.angle).toBeCloseTo(Math.atan2(4, 3))
  })

  it('generates smooth SVG path data for draw strokes', () => {
    const d = DrawModel.toSvgData([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 20, y: 0 },
    ])

    expect(d).toMatch(/^M 0\.00,0\.00 C .+ 10\.00,10\.00 C .+ 20\.00,0\.00$/)
  })

  it('generates closed SVG path data for stylus strokes', () => {
    const d = StylusModel.getSvgData(
      [
        { x: 0, y: 0, pressure: 0.5 },
        { x: 10, y: 10, pressure: 0.5 },
        { x: 20, y: 5, pressure: 0.5 },
      ],
      { color: '#000', size: 4 },
    )

    expect(d.startsWith('M ')).toBe(true)
    expect(d.endsWith(' Z')).toBe(true)
  })

  it('returns empty string for empty stylus points', () => {
    expect(StylusModel.getSvgData([], { color: '#000', size: 4 })).toBe('')
  })
})
