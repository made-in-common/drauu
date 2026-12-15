// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDrauu } from './drauu'

interface PointerEventInitWithCoords extends PointerEventInit {
  pageX?: number
  pageY?: number
}

function createMockSvg(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.id = 'canvas'
  Object.defineProperty(svg, 'createSVGPoint', {
    value: () => {
      const point = {
        x: 0,
        y: 0,
        matrixTransform: () => ({ x: point.x, y: point.y }),
      }
      return point
    },
  })
  Object.defineProperty(svg, 'getScreenCTM', {
    value: () => ({
      inverse: () => undefined,
    }),
  })
  Object.defineProperty(svg, 'getBoundingClientRect', {
    value: () => ({
      left: 0,
      top: 0,
      width: 500,
      height: 500,
      right: 500,
      bottom: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }),
  })
  document.body.appendChild(svg)
  return svg
}

function createPointer(type: string, x: number, y: number, init: PointerEventInitWithCoords = {}): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    clientX: x,
    clientY: y,
    pressure: 0.5,
    ...init,
  })
  Object.defineProperty(event, 'pageX', { value: init.pageX ?? x })
  Object.defineProperty(event, 'pageY', { value: init.pageY ?? y })
  return event
}

describe('drauu core', () => {
  let svg: SVGSVGElement

  beforeEach(() => {
    document.body.innerHTML = ''
    svg = createMockSvg()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('mounts via selector, emits lifecycle events, and unmounts cleanly', () => {
    const onMounted = vi.fn()
    const onUnmounted = vi.fn()
    const drauu = createDrauu()

    drauu.on('mounted', onMounted)
    drauu.on('unmounted', onUnmounted)

    expect(drauu.mounted).toBe(false)
    drauu.mount('#canvas')
    expect(drauu.mounted).toBe(true)
    expect(drauu.el).toBe(svg)
    expect(onMounted).toHaveBeenCalledTimes(1)

    expect(() => drauu.mount(svg)).toThrow('already mounted')

    drauu.unmount()
    expect(drauu.mounted).toBe(false)
    expect(drauu.el).toBeNull()
    expect(onUnmounted).toHaveBeenCalledTimes(1)
  })

  it('rejects missing or non-svg mount targets', () => {
    const drauu = createDrauu()
    expect(() => drauu.mount('#missing')).toThrow('target element not found')

    const div = document.createElement('div')
    div.id = 'not-svg'
    document.body.appendChild(div)
    expect(() => drauu.mount('#not-svg')).toThrow('can only mount to a SVG element')
  })

  it('draws stylus strokes, commits nodes, and supports undo/redo/dump/load/clear', () => {
    const committed = vi.fn()
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#ff0000', size: 4, mode: 'stylus' },
    })
    drauu.on('committed', committed)

    svg.dispatchEvent(createPointer('pointerdown', 10, 10))
    window.dispatchEvent(createPointer('pointermove', 30, 30))
    window.dispatchEvent(createPointer('pointerup', 30, 30))

    expect(committed).toHaveBeenCalledTimes(1)
    expect(svg.children.length).toBe(1)
    expect(drauu.canUndo()).toBe(true)
    expect(drauu.canRedo()).toBe(false)

    const dumped = drauu.dump()
    expect(dumped).toContain('<path')

    expect(drauu.undo()).toBe(true)
    expect(svg.children.length).toBe(0)
    expect(drauu.canUndo()).toBe(false)
    expect(drauu.canRedo()).toBe(true)

    expect(drauu.redo()).toBe(true)
    expect(svg.children.length).toBe(1)

    drauu.clear()
    expect(svg.children.length).toBe(0)
    expect(drauu.canUndo()).toBe(false)

    drauu.load(dumped)
    expect(svg.children.length).toBe(1)

    drauu.unmount()
  })

  it('filters input based on acceptsInputTypes', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      acceptsInputTypes: ['pen'],
    })

    svg.dispatchEvent(createPointer('pointerdown', 10, 10, { pointerType: 'mouse' }))
    window.dispatchEvent(createPointer('pointermove', 30, 30, { pointerType: 'mouse' }))
    window.dispatchEvent(createPointer('pointerup', 30, 30, { pointerType: 'mouse' }))
    expect(svg.children.length).toBe(0)

    svg.dispatchEvent(createPointer('pointerdown', 10, 10, { pointerType: 'pen' }))
    window.dispatchEvent(createPointer('pointermove', 30, 30, { pointerType: 'pen' }))
    window.dispatchEvent(createPointer('pointerup', 30, 30, { pointerType: 'pen' }))
    expect(svg.children.length).toBe(1)

    drauu.unmount()
  })

  it('erases intersecting SVG geometry elements and supports undo/redo', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
    })

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
    Object.defineProperty(line, 'getTotalLength', {
      value: () => 100,
    })
    Object.defineProperty(line, 'getPointAtLength', {
      value: (dist: number) => ({ x: dist, y: 50 }),
    })
    drauu._appendNode(line)
    expect(svg.children.length).toBe(1)

    drauu.mode = 'eraseLine'
    svg.dispatchEvent(createPointer('pointerdown', 50, 0))
    window.dispatchEvent(createPointer('pointermove', 50, 100))
    window.dispatchEvent(createPointer('pointerup', 50, 100))

    expect(svg.children.length).toBe(0)
    expect(drauu.undo()).toBe(true)
    expect(svg.children.length).toBe(1)
    expect(drauu.redo()).toBe(true)
    expect(svg.children.length).toBe(0)

    drauu.unmount()
  })

  it('normalizes non-pen pressure to 0.5 while preserving pen pressure', () => {
    for (const coordinateTransform of [false, true]) {
      const drauu = createDrauu({
        el: svg,
        coordinateTransform,
      })

      expect(drauu.model.getMousePosition(createPointer('pointerdown', 10, 20, { pointerType: 'mouse', pressure: 0.9 })).pressure).toBe(0.5)
      expect(drauu.model.getMousePosition(createPointer('pointerdown', 10, 20, { pointerType: 'touch', pressure: 1 })).pressure).toBe(0.5)
      expect(drauu.model.getMousePosition(createPointer('pointerdown', 10, 20, { pointerType: 'touch', pressure: 0 })).pressure).toBe(0.5)
      expect(drauu.model.getMousePosition(createPointer('pointerdown', 10, 20, { pointerType: 'pen', pressure: 0.25 })).pressure).toBe(0.25)

      drauu.unmount()
    }

    const drawStroke = (pointerType: string, pressure: number): string => {
      svg.innerHTML = ''
      const drauu = createDrauu({
        el: svg,
        coordinateTransform: false,
        brush: { color: '#000', size: 6, mode: 'stylus' },
      })

      svg.dispatchEvent(createPointer('pointerdown', 10, 10, { pointerType, pressure }))
      window.dispatchEvent(createPointer('pointermove', 30, 25, { pointerType, pressure }))
      window.dispatchEvent(createPointer('pointermove', 60, 40, { pointerType, pressure }))
      window.dispatchEvent(createPointer('pointerup', 60, 40, { pointerType, pressure }))

      const d = svg.querySelector('path')?.getAttribute('d') ?? ''
      drauu.unmount()
      return d
    }

    const mouseStroke = drawStroke('mouse', 0.5)
    const touchStroke = drawStroke('touch', 1)
    const lightPenStroke = drawStroke('pen', 0.2)
    const heavyPenStroke = drawStroke('pen', 0.9)

    expect(mouseStroke).not.toBe('')
    expect(touchStroke).toBe(mouseStroke)
    expect(lightPenStroke).not.toBe(heavyPenStroke)
  })
})
