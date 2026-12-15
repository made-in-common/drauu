// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createDrauu } from '../drauu'
import { DrawModel } from './draw'
import { StylusModel } from './stylus'

function createDrawModel(arrowEnd = false): DrawModel {
  const drauu = createDrauu({
    brush: {
      color: '#ff0000',
      size: 4,
      mode: 'draw',
      arrowEnd,
    },
  })
  return drauu.model as DrawModel
}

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

  it('returns plain path element when arrowEnd is falsy', () => {
    const model = createDrawModel(false)
    const node = model.onStart({ x: 0, y: 0 })

    expect(node.tagName.toLowerCase()).toBe('path')
    expect(node.getAttribute('marker-end')).toBeNull()
    expect(node.children.length).toBe(0)
  })

  it('wraps defs marker and path inside a <g> with marker-end when arrowEnd is true', () => {
    const model = createDrawModel(true)
    const node = model.onStart({ x: 0, y: 0 })

    expect(node.tagName.toLowerCase()).toBe('g')
    const defs = node.querySelector('defs')
    const marker = defs?.querySelector('marker')
    const path = Array.from(node.children).find(el => el.tagName.toLowerCase() === 'path')

    expect(defs).not.toBeNull()
    expect(marker).not.toBeNull()
    expect(path).toBe(model.el)
    expect(path?.children.length).toBe(0)
    expect(path?.getAttribute('marker-end')).toBe(`url(#${marker?.getAttribute('id')})`)

    model.onMove({ x: 10, y: 10 })
    model.onMove({ x: 20, y: 5 })
    expect(path?.getAttribute('d')).toContain('M 0.00,0.00')

    Object.defineProperty(path!, 'getTotalLength', {
      value: () => 25,
    })
    expect(model.onEnd()).toBe(true)
    expect(path?.getAttribute('marker-end')).toBe(`url(#${marker?.getAttribute('id')})`)
    expect(model.el).toBeNull()
  })

  it('draws a dot and removes marker-end when path length is 0', () => {
    const model = createDrawModel(true)
    const node = model.onStart({ x: 10, y: 20 })
    const path = Array.from(node.children).find(el => el.tagName.toLowerCase() === 'path')!

    Object.defineProperty(path, 'getTotalLength', {
      value: () => 0,
    })

    expect(model.onEnd()).toBe(true)
    expect(path.getAttribute('fill')).toBe('#ff0000')
    expect(path.getAttribute('stroke-width')).toBe('0')
    expect(path.getAttribute('marker-end')).toBeNull()
    expect(path.getAttribute('d')).toContain('a 2,2')
  })

  it('guards getTotalLength() errors in onEnd() for non-rendered or detached nodes', () => {
    const model = createDrawModel(false)
    const path = model.onStart({ x: 0, y: 0 })
    model.onMove({ x: 10, y: 10 })

    Object.defineProperty(path, 'getTotalLength', {
      value: vi.fn(() => {
        throw new Error('This element is non-rendered element.')
      }),
    })

    expect(() => model.onEnd()).not.toThrow()
    expect(model.onEnd()).toBe(false)
    expect(model.el).toBeNull()
  })

  it('does not create detached elements when onMove is called without an active stroke', () => {
    const model = createDrawModel(false)
    expect(model.onMove({ x: 5, y: 5 })).toBe(false)
    expect(model.el).toBeNull()
  })
})
