// @vitest-environment happy-dom
import type { EraserModel } from './models'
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

function mockHorizontalLineGeometry(el: SVGElement, y: number, length = 100): void {
  Object.defineProperty(el, 'getTotalLength', {
    configurable: true,
    value: () => length,
  })
  Object.defineProperty(el, 'getPointAtLength', {
    configurable: true,
    value: (dist: number) => ({ x: dist, y }),
  })
}

function createMockLine(y = 50, length = 100): SVGLineElement {
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
  line.setAttribute('x1', '0')
  line.setAttribute('y1', String(y))
  line.setAttribute('x2', String(length))
  line.setAttribute('y2', String(y))
  mockHorizontalLineGeometry(line, y, length)
  return line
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

  it.each(['pointerup', 'pointercancel'])('ends the original stroke on %s after acceptsInputTypes changes', (type) => {
    const drauu = createDrauu({ el: svg, coordinateTransform: false })
    const onEnd = vi.fn()
    drauu.on('end', onEnd)

    svg.dispatchEvent(createPointer('pointerdown', 10, 10))
    drauu.options.acceptsInputTypes = ['pen']

    window.dispatchEvent(createPointer(type, 20, 20, { pointerId: 2, pointerType: 'pen' }))
    expect(drauu.drawing).toBe(true)
    expect(onEnd).not.toHaveBeenCalled()

    window.dispatchEvent(createPointer(type, 30, 30))
    expect(drauu.drawing).toBe(false)
    expect(onEnd).toHaveBeenCalledTimes(1)

    drauu.unmount()
  })

  it('erases intersecting SVG geometry elements and supports undo/redo', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
    })

    const line = createMockLine(50)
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

  it('cleanly resets active stroke state when clear() is called mid-stroke', () => {
    const committed = vi.fn()
    const canceled = vi.fn()
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'draw' },
    })
    drauu.on('committed', committed)
    drauu.on('canceled', canceled)

    svg.dispatchEvent(createPointer('pointerdown', 10, 10, { pointerId: 1 }))
    window.dispatchEvent(createPointer('pointermove', 25, 25, { pointerId: 1 }))
    expect(drauu.drawing).toBe(true)
    expect(svg.children.length).toBe(1)

    drauu.clear()

    expect(drauu.drawing).toBe(false)
    expect(drauu.model.el).toBeNull()
    expect(svg.children.length).toBe(0)
    expect(drauu.canUndo()).toBe(false)
    expect(canceled).toHaveBeenCalledTimes(1)

    // Subsequent pointer events from the interrupted stroke must not crash or commit
    expect(() => {
      window.dispatchEvent(createPointer('pointermove', 40, 40, { pointerId: 1 }))
      window.dispatchEvent(createPointer('pointerup', 40, 40, { pointerId: 1 }))
    }).not.toThrow()
    expect(committed).not.toHaveBeenCalled()
    expect(svg.children.length).toBe(0)

    // Subsequent stroke from a different pointerId works (originalPointerId was reset)
    drauu.mode = 'stylus'
    svg.dispatchEvent(createPointer('pointerdown', 15, 15, { pointerId: 2 }))
    window.dispatchEvent(createPointer('pointermove', 35, 35, { pointerId: 2 }))
    window.dispatchEvent(createPointer('pointerup', 35, 35, { pointerId: 2 }))
    expect(svg.children.length).toBe(1)
    expect(committed).toHaveBeenCalledTimes(1)

    drauu.unmount()
  })

  it('cleanly cancels mid-stroke state when clear() is called during eraseLine', () => {
    const committed = vi.fn()
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
    })
    drauu.on('committed', committed)

    const line = createMockLine(50)
    drauu._appendNode(line)

    drauu.mode = 'eraseLine'
    svg.dispatchEvent(createPointer('pointerdown', 50, 0, { pointerId: 1 }))
    window.dispatchEvent(createPointer('pointermove', 50, 100, { pointerId: 1 }))
    expect(svg.children.length).toBe(0)
    expect(drauu.drawing).toBe(true)

    drauu.clear()
    expect(drauu.drawing).toBe(false)
    expect(svg.children.length).toBe(0)
    expect(drauu.canUndo()).toBe(false)
    expect((drauu.model as EraserModel).pathFragments).toEqual([])

    window.dispatchEvent(createPointer('pointermove', 60, 100, { pointerId: 1 }))
    window.dispatchEvent(createPointer('pointerup', 60, 100, { pointerId: 1 }))
    expect(committed).not.toHaveBeenCalled()
    expect(drauu.canUndo()).toBe(false)

    drauu.unmount()
  })

  it('aborts active strokes cleanly when switching mode mid-stroke', () => {
    const committed = vi.fn()
    const canceled = vi.fn()
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'stylus' },
    })
    drauu.on('committed', committed)
    drauu.on('canceled', canceled)

    svg.dispatchEvent(createPointer('pointerdown', 10, 10, { pointerId: 1 }))
    window.dispatchEvent(createPointer('pointermove', 30, 30, { pointerId: 1 }))
    expect(drauu.drawing).toBe(true)
    expect(svg.children.length).toBe(1)

    const oldModel = drauu.model
    drauu.mode = 'line'

    expect(drauu.drawing).toBe(false)
    expect(oldModel.el).toBeNull()
    expect(svg.children.length).toBe(0)
    expect(canceled).toHaveBeenCalledTimes(1)

    // Leftover move/up events from interrupted stroke must be ignored
    window.dispatchEvent(createPointer('pointermove', 50, 50, { pointerId: 1 }))
    window.dispatchEvent(createPointer('pointerup', 50, 50, { pointerId: 1 }))
    expect(committed).not.toHaveBeenCalled()
    expect(svg.children.length).toBe(0)

    // New stroke in new mode works cleanly
    drauu.mode = 'stylus'
    svg.dispatchEvent(createPointer('pointerdown', 10, 10, { pointerId: 2 }))
    window.dispatchEvent(createPointer('pointermove', 30, 30, { pointerId: 2 }))
    window.dispatchEvent(createPointer('pointerup', 30, 30, { pointerId: 2 }))
    expect(svg.children.length).toBe(1)
    expect(committed).toHaveBeenCalledTimes(1)

    drauu.unmount()
  })

  it('restores partially erased elements when switching mode or calling cancel() mid-erase', () => {
    const canceled = vi.fn()
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
    })
    drauu.on('canceled', canceled)

    const line = createMockLine(50)
    drauu._appendNode(line)

    drauu.mode = 'eraseLine'
    svg.dispatchEvent(createPointer('pointerdown', 50, 0))
    window.dispatchEvent(createPointer('pointermove', 50, 100))
    expect(svg.children.length).toBe(0)

    // Direct cancel() restores the node and refreshes eraser fragments
    drauu.cancel()
    expect(drauu.drawing).toBe(false)
    expect(svg.children.length).toBe(1)
    expect(canceled).toHaveBeenCalledTimes(1)
    expect((drauu.model as EraserModel).pathFragments.length).toBeGreaterThan(0)

    // Can still erase again, then switch mode mid-erase to abort
    svg.dispatchEvent(createPointer('pointerdown', 50, 0))
    window.dispatchEvent(createPointer('pointermove', 50, 100))
    expect(svg.children.length).toBe(0)

    drauu.mode = 'stylus'
    expect(drauu.drawing).toBe(false)
    expect(svg.children.length).toBe(1)
    expect(canceled).toHaveBeenCalledTimes(2)

    drauu.unmount()
  })

  it('cancels draw stroke cleanly when path.getTotalLength() throws on pointerup', () => {
    const committed = vi.fn()
    const canceled = vi.fn()
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'draw' },
    })
    drauu.on('committed', committed)
    drauu.on('canceled', canceled)

    svg.dispatchEvent(createPointer('pointerdown', 10, 10))
    window.dispatchEvent(createPointer('pointermove', 30, 30))

    const path = drauu.model.el!
    Object.defineProperty(path, 'getTotalLength', {
      value: () => {
        throw new Error('This element is non-rendered element.')
      },
    })

    expect(() => {
      window.dispatchEvent(createPointer('pointerup', 30, 30))
    }).not.toThrow()

    expect(drauu.drawing).toBe(false)
    expect(svg.children.length).toBe(0)
    expect(committed).not.toHaveBeenCalled()
    expect(canceled).toHaveBeenCalledTimes(1)

    drauu.unmount()
  })

  it('does not trigger model redraw on keyboard modifiers when not drawing', () => {
    const changed = vi.fn()
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'stylus' },
    })

    svg.dispatchEvent(createPointer('pointerdown', 10, 10))
    window.dispatchEvent(createPointer('pointermove', 30, 30))
    window.dispatchEvent(createPointer('pointerup', 30, 30))

    drauu.on('changed', changed)
    window.dispatchEvent(new KeyboardEvent('keydown', { shiftKey: true }))

    expect(drauu.model.el).toBeNull()
    expect(changed).not.toHaveBeenCalled()

    drauu.unmount()
  })

  it('tracks pointerId 0 properly during active strokes', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'stylus' },
    })

    svg.dispatchEvent(createPointer('pointerdown', 10, 10, { pointerId: 0 }))
    // Different pointer should not end the stroke started by pointerId 0
    window.dispatchEvent(createPointer('pointerup', 20, 20, { pointerId: 1 }))
    expect(drauu.drawing).toBe(true)

    window.dispatchEvent(createPointer('pointerup', 30, 30, { pointerId: 0 }))
    expect(drauu.drawing).toBe(false)

    drauu.unmount()
  })

  it('supports DrawModel arrowEnd end-to-end with undo, redo, and eraser', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: {
        color: '#00aa00',
        size: 4,
        mode: 'draw',
        arrowEnd: true,
      },
    })

    svg.dispatchEvent(createPointer('pointerdown', 0, 50))
    window.dispatchEvent(createPointer('pointermove', 100, 50))
    const path = drauu.model.el!
    mockHorizontalLineGeometry(path, 50, 100)
    window.dispatchEvent(createPointer('pointerup', 100, 50))

    expect(svg.children.length).toBe(1)
    const group = svg.children[0]
    expect(group.tagName.toLowerCase()).toBe('g')
    const marker = group.querySelector('defs > marker')
    const strokePath = Array.from(group.children).find(el => el.tagName.toLowerCase() === 'path')
    expect(marker).not.toBeNull()
    expect(strokePath?.getAttribute('marker-end')).toBe(`url(#${marker?.getAttribute('id')})`)
    expect(strokePath?.children.length).toBe(0)

    // Erase the grouped arrow stroke cleanly
    drauu.mode = 'eraseLine'
    svg.dispatchEvent(createPointer('pointerdown', 50, 0))
    window.dispatchEvent(createPointer('pointermove', 50, 100))
    window.dispatchEvent(createPointer('pointerup', 50, 100))
    expect(svg.children.length).toBe(0)

    expect(drauu.undo()).toBe(true)
    expect(svg.children.length).toBe(1)
    expect(svg.children[0]).toBe(group)

    drauu.unmount()
  })

  it('keeps EraserModel pathFragments in sync across undo(), redo(), and load() without toggling modes', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'stylus' },
    })

    // Draw stroke 1 via normal stylus flow, then mock its geometry for eraser
    svg.dispatchEvent(createPointer('pointerdown', 0, 50))
    window.dispatchEvent(createPointer('pointermove', 100, 50))
    window.dispatchEvent(createPointer('pointerup', 100, 50))
    const stroke1 = svg.children[0] as SVGElement
    mockHorizontalLineGeometry(stroke1, 50, 100)

    // Switch to eraseLine, erase stroke1, undo (staying in eraseLine), then erase again immediately
    drauu.mode = 'eraseLine'
    svg.dispatchEvent(createPointer('pointerdown', 50, 0))
    window.dispatchEvent(createPointer('pointermove', 50, 100))
    window.dispatchEvent(createPointer('pointerup', 50, 100))
    expect(svg.children.length).toBe(0)

    expect(drauu.undo()).toBe(true)
    expect(svg.children.length).toBe(1)

    // Erase restored stroke WITHOUT toggling modes
    svg.dispatchEvent(createPointer('pointerdown', 50, 0))
    window.dispatchEvent(createPointer('pointermove', 50, 100))
    window.dispatchEvent(createPointer('pointerup', 50, 100))
    expect(svg.children.length).toBe(0)

    // Undo twice to remove stroke1, then redo it while still in eraseLine mode
    expect(drauu.undo()).toBe(true)
    expect(drauu.undo()).toBe(true)
    expect(svg.children.length).toBe(0)
    expect(drauu.redo()).toBe(true)
    expect(svg.children.length).toBe(1)

    // Erase redone stroke WITHOUT toggling modes
    svg.dispatchEvent(createPointer('pointerdown', 50, 0))
    window.dispatchEvent(createPointer('pointermove', 50, 100))
    window.dispatchEvent(createPointer('pointerup', 50, 100))
    expect(svg.children.length).toBe(0)

    drauu.unmount()
  })

  it('does not commit no-op operations or wipe the redo stack when dragging eraser across empty space', () => {
    const committed = vi.fn()
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'stylus' },
    })

    // Draw two strokes, undo the second so redo stack is non-empty
    svg.dispatchEvent(createPointer('pointerdown', 0, 10))
    window.dispatchEvent(createPointer('pointermove', 20, 10))
    window.dispatchEvent(createPointer('pointerup', 20, 10))

    svg.dispatchEvent(createPointer('pointerdown', 0, 80))
    window.dispatchEvent(createPointer('pointermove', 20, 80))
    window.dispatchEvent(createPointer('pointerup', 20, 80))

    expect(drauu.undo()).toBe(true)
    expect(drauu.canUndo()).toBe(true)
    expect(drauu.canRedo()).toBe(true)

    drauu.on('committed', committed)
    drauu.mode = 'eraseLine'

    // Drag eraser across empty space
    svg.dispatchEvent(createPointer('pointerdown', 200, 200))
    window.dispatchEvent(createPointer('pointermove', 250, 250))
    window.dispatchEvent(createPointer('pointerup', 250, 250))

    expect(committed).not.toHaveBeenCalled()
    expect(drauu.canRedo()).toBe(true)
    expect(drauu.redo()).toBe(true)
    expect(svg.children.length).toBe(2)

    drauu.unmount()
  })

  it('does not duplicate erased elements when a single eraser move intersects the same element multiple times', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
    })

    // V-shaped path that crosses y = 50 twice (once going down, once going up)
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    Object.defineProperty(path, 'getTotalLength', {
      value: () => 200,
    })
    Object.defineProperty(path, 'getPointAtLength', {
      value: (dist: number) => dist <= 100
        ? { x: 20, y: dist }
        : { x: 80, y: 200 - dist },
    })
    drauu._appendNode(path)

    const removeSpy = vi.spyOn(drauu, '_removeNode')
    const restoreSpy = vi.spyOn(drauu, '_restoreNode')

    drauu.mode = 'eraseLine'
    svg.dispatchEvent(createPointer('pointerdown', 0, 50))
    window.dispatchEvent(createPointer('pointermove', 100, 50))
    window.dispatchEvent(createPointer('pointerup', 100, 50))

    expect(svg.children.length).toBe(0)
    expect(removeSpy).toHaveBeenCalledTimes(1)

    expect(drauu.undo()).toBe(true)
    expect(svg.children.length).toBe(1)
    expect(restoreSpy).toHaveBeenCalledTimes(1)

    drauu.unmount()
  })

  it('guards getTotalLength() failures in EraserModel without skipping valid siblings', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
    })

    const broken = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    Object.defineProperty(broken, 'getTotalLength', {
      value: () => {
        throw new Error('This element is non-rendered element.')
      },
    })
    const valid = createMockLine(50)

    drauu._appendNode(broken)
    drauu._appendNode(valid)

    expect(() => {
      drauu.mode = 'eraseLine'
    }).not.toThrow()

    svg.dispatchEvent(createPointer('pointerdown', 50, 0))
    window.dispatchEvent(createPointer('pointermove', 50, 100))
    window.dispatchEvent(createPointer('pointerup', 50, 100))

    expect(svg.children.length).toBe(1)
    expect(svg.children[0]).toBe(broken)

    drauu.unmount()
  })

  it('registers loaded SVG elements with data-drauu_index so erase and undo preserve DOM order', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
    })

    drauu.load('<line id="first" data-drauu_index="9" x1="0" y1="30" x2="100" y2="30" /><line id="second" x1="0" y1="80" x2="100" y2="80" />')

    expect(svg.children.length).toBe(2)
    const first = svg.children[0] as SVGElement
    const second = svg.children[1] as SVGElement
    expect(first.dataset.drauu_index).toBe('0')
    expect(second.dataset.drauu_index).toBe('1')

    mockHorizontalLineGeometry(first, 30, 100)
    mockHorizontalLineGeometry(second, 80, 100)

    drauu.mode = 'eraseLine'
    // Erase only the first loaded element
    svg.dispatchEvent(createPointer('pointerdown', 50, 0))
    window.dispatchEvent(createPointer('pointermove', 50, 50))
    window.dispatchEvent(createPointer('pointerup', 50, 50))

    expect(svg.children.length).toBe(1)
    expect(svg.children[0].id).toBe('second')

    // Undo restores the first element in its original position before second
    expect(drauu.undo()).toBe(true)
    expect(svg.children.length).toBe(2)
    expect(svg.children[0].id).toBe('first')
    expect(svg.children[1].id).toBe('second')

    // Redo removes it cleanly again
    expect(drauu.redo()).toBe(true)
    expect(svg.children.length).toBe(1)
    expect(svg.children[0].id).toBe('second')

    drauu.unmount()
  })

  it('refreshes eraser fragments when load() is called while eraseLine mode is active', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'eraseLine' },
    })

    const proto = Object.getPrototypeOf(document.createElementNS('http://www.w3.org/2000/svg', 'line')) as SVGElement
    const origGetTotalLength = Object.getOwnPropertyDescriptor(proto, 'getTotalLength')
    const origGetPointAtLength = Object.getOwnPropertyDescriptor(proto, 'getPointAtLength')
    try {
      mockHorizontalLineGeometry(proto, 50, 100)

      drauu.load('<line id="loaded-live" x1="0" y1="50" x2="100" y2="50" />')
      expect(svg.children.length).toBe(1)

      svg.dispatchEvent(createPointer('pointerdown', 50, 0))
      window.dispatchEvent(createPointer('pointermove', 50, 100))
      window.dispatchEvent(createPointer('pointerup', 50, 100))
      expect(svg.children.length).toBe(0)

      expect(drauu.undo()).toBe(true)
      expect(svg.children.length).toBe(1)
      expect(svg.children[0].id).toBe('loaded-live')
    }
    finally {
      if (origGetTotalLength)
        Object.defineProperty(proto, 'getTotalLength', origGetTotalLength)
      else
        Reflect.deleteProperty(proto, 'getTotalLength')
      if (origGetPointAtLength)
        Object.defineProperty(proto, 'getPointAtLength', origGetPointAtLength)
      else
        Reflect.deleteProperty(proto, 'getPointAtLength')
    }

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

  it('indexes pre-existing SVG children on mount() so erase and undo preserve DOM order', () => {
    const first = createMockLine(30)
    first.id = 'pre-first'
    const second = createMockLine(80)
    second.id = 'pre-second'
    svg.append(first, second)

    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'eraseLine' },
    })

    expect(first.dataset.drauu_index).toBe('0')
    expect(second.dataset.drauu_index).toBe('1')

    // Erase only the second pre-existing element
    svg.dispatchEvent(createPointer('pointerdown', 50, 60))
    window.dispatchEvent(createPointer('pointermove', 50, 100))
    window.dispatchEvent(createPointer('pointerup', 50, 100))
    expect(svg.children.length).toBe(1)
    expect(svg.children[0].id).toBe('pre-first')

    // Undo restores second AFTER first, not prepended before first
    expect(drauu.undo()).toBe(true)
    expect(svg.children.length).toBe(2)
    expect(svg.children[0].id).toBe('pre-first')
    expect(svg.children[1].id).toBe('pre-second')

    drauu.unmount()
  })

  it('emits changed when cancel() modifies the SVG during draw or erase', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'stylus' },
    })

    let lastDump = ''
    const changed = vi.fn(() => {
      lastDump = drauu.dump()
    })
    drauu.on('changed', changed)

    // Mid-draw cancel removes temporary path and notifies changed listeners
    svg.dispatchEvent(createPointer('pointerdown', 10, 10))
    window.dispatchEvent(createPointer('pointermove', 30, 30))
    expect(lastDump).toContain('<path')
    changed.mockClear()

    drauu.cancel()
    expect(changed).toHaveBeenCalledTimes(1)
    expect(lastDump).toBe('')

    // Idle cancel does not emit changed
    changed.mockClear()
    drauu.cancel()
    expect(changed).not.toHaveBeenCalled()

    // Mid-erase cancel restores erased element and notifies changed listeners
    const line = createMockLine(50)
    line.id = 'restored-line'
    drauu._appendNode(line)
    drauu.mode = 'eraseLine'

    svg.dispatchEvent(createPointer('pointerdown', 50, 0))
    window.dispatchEvent(createPointer('pointermove', 50, 100))
    expect(lastDump).toBe('')
    changed.mockClear()

    drauu.cancel()
    expect(changed).toHaveBeenCalledTimes(1)
    expect(lastDump).toContain('restored-line')

    drauu.unmount()
  })

  it('aborts eventStart() cleanly if a start listener clears, switches mode, or unmounts', () => {
    for (const action of ['clear', 'mode', 'unmount'] as const) {
      svg.innerHTML = ''
      const drauu = createDrauu({
        el: svg,
        coordinateTransform: false,
        brush: { color: '#000', size: 3, mode: 'stylus' },
      })

      drauu.on('start', () => {
        if (action === 'clear')
          drauu.clear()
        else if (action === 'mode')
          drauu.mode = 'line'
        else
          drauu.unmount()
      })

      expect(() => {
        svg.dispatchEvent(createPointer('pointerdown', 10, 10))
      }).not.toThrow()

      expect(drauu.drawing).toBe(false)
      expect(drauu.model.el).toBeNull()
      expect(svg.children.length).toBe(0)

      if (drauu.mounted)
        drauu.unmount()
    }
  })

  it('preserves history element indices across unmount() and remount()', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'stylus' },
    })

    // Draw A (index 0) and B (index 1)
    svg.dispatchEvent(createPointer('pointerdown', 0, 30))
    window.dispatchEvent(createPointer('pointermove', 100, 30))
    window.dispatchEvent(createPointer('pointerup', 100, 30))
    const strokeA = svg.children[0] as SVGElement
    strokeA.id = 'stroke-a'
    mockHorizontalLineGeometry(strokeA, 30, 100)

    svg.dispatchEvent(createPointer('pointerdown', 0, 80))
    window.dispatchEvent(createPointer('pointermove', 100, 80))
    window.dispatchEvent(createPointer('pointerup', 100, 80))
    const strokeB = svg.children[1] as SVGElement
    strokeB.id = 'stroke-b'
    mockHorizontalLineGeometry(strokeB, 80, 100)

    // Erase A, then unmount and remount the same SVG
    drauu.mode = 'eraseLine'
    svg.dispatchEvent(createPointer('pointerdown', 50, 0))
    window.dispatchEvent(createPointer('pointermove', 50, 50))
    window.dispatchEvent(createPointer('pointerup', 50, 50))
    expect(Array.from(svg.children, el => el.id)).toEqual(['stroke-b'])

    drauu.unmount()
    drauu.mount(svg)
    expect(strokeB.dataset.drauu_index).toBe('1')

    // Undo erase A, undo draw B, redo draw B -> order must remain [A, B]
    expect(drauu.undo()).toBe(true)
    expect(Array.from(svg.children, el => el.id)).toEqual(['stroke-a', 'stroke-b'])

    expect(drauu.undo()).toBe(true)
    expect(Array.from(svg.children, el => el.id)).toEqual(['stroke-a'])

    expect(drauu.redo()).toBe(true)
    expect(Array.from(svg.children, el => el.id)).toEqual(['stroke-a', 'stroke-b'])

    drauu.unmount()
  })

  it('skips emitting changed in cancel() if a canceled listener unmounts', () => {
    const drauu = createDrauu({
      el: svg,
      coordinateTransform: false,
      brush: { color: '#000', size: 3, mode: 'stylus' },
    })

    const changed = vi.fn(() => drauu.dump())
    drauu.on('canceled', () => drauu.unmount())

    svg.dispatchEvent(createPointer('pointerdown', 10, 10))
    window.dispatchEvent(createPointer('pointermove', 30, 30))

    drauu.on('changed', changed)
    expect(() => drauu.cancel()).not.toThrow()
    expect(drauu.mounted).toBe(false)
    expect(changed).not.toHaveBeenCalled()
  })
})
