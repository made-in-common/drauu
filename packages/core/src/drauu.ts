import type { DrauuModel, EraserModel } from './models'
import type { Brush, DrawingMode, EventsMap, Operation, Options } from './types'
import { createNanoEvents } from 'nanoevents'
import { createModels } from './models'

function indexSvgElements(el: SVGSVGElement, preserveExisting = false): (SVGElement | null)[] {
  const elements: (SVGElement | null)[] = []
  for (const child of Array.from(el.children)) {
    const node = child as SVGElement
    const raw = preserveExisting ? node.dataset.drauu_index : undefined
    const existing = raw
      ? Number(raw)
      : Number.NaN
    if (Number.isInteger(existing) && existing >= 0 && !elements[existing]) {
      while (elements.length < existing)
        elements.push(null)
      elements[existing] = node
    }
    else {
      const index = elements.push(node) - 1
      node.dataset.drauu_index = index.toString()
    }
  }
  return elements
}

export class Drauu {
  el: SVGSVGElement | null = null
  svgPoint: DOMPoint | null = null
  eventEl: Element | null = null
  shiftPressed = false
  altPressed = false
  drawing = false

  private _emitter = createNanoEvents<EventsMap>()
  private _originalPointerId: number | null = null
  private _models = createModels(this)
  private _currentNode: SVGElement | undefined
  private _opStack: Operation[] = []
  private _opIndex = 0
  private _disposables: (() => void)[] = []
  private _elements: (SVGElement | null)[] = []

  constructor(public options: Options = {}) {
    if (!this.options.brush)
      this.options.brush = { color: 'black', size: 3, mode: 'stylus' }
    if (options.el)
      this.mount(options.el, options.eventTarget, options.window)
  }

  get model(): DrauuModel {
    return this._models[this.mode]
  }

  get mounted(): boolean {
    return !!this.el
  }

  get mode(): DrawingMode {
    return this.options.brush!.mode || 'stylus'
  }

  set mode(v: DrawingMode) {
    this.cancel()

    const unselected = this._models[this.mode]
    unselected.onUnselected()

    this.options.brush!.mode = v
    this.model.onSelected(this.el)
  }

  get brush(): Brush {
    return this.options.brush!
  }

  set brush(v: Brush) {
    this.options.brush = v
  }

  resolveSelector<T extends Element = Element>(selector: string | T | null | undefined): T | null {
    if (typeof selector === 'string')
      return document.querySelector<T>(selector)
    else
      return selector || null
  }

  mount(el: string | SVGSVGElement, eventEl?: string | Element, listenWindow: Window = window): void {
    if (this.el)
      throw new Error('[drauu] already mounted, unmount previous target first')

    this.el = this.resolveSelector(el)

    if (!this.el)
      throw new Error('[drauu] target element not found')
    if (this.el.tagName.toLocaleLowerCase() !== 'svg')
      throw new Error('[drauu] can only mount to a SVG element')
    if (!this.el.createSVGPoint)
      throw new Error('[drauu] SVG element must be create by document.createElementNS(\'http://www.w3.org/2000/svg\', \'svg\')')

    this.svgPoint = this.el.createSVGPoint()

    const target: Element = this.resolveSelector(eventEl) || this.el

    const start: EventListener = event => this.eventStart(event as PointerEvent)
    const move = this.eventMove.bind(this)
    const end = this.eventEnd.bind(this)
    const keyboard = this.eventKeyboard.bind(this)
    const touchMove = this.touchMove.bind(this)

    target.addEventListener('pointerdown', start, { passive: false })
    listenWindow.addEventListener('pointermove', move, { passive: false })
    listenWindow.addEventListener('pointerup', end, { passive: false })
    listenWindow.addEventListener('pointercancel', end, { passive: false })
    listenWindow.addEventListener('keydown', keyboard, false)
    listenWindow.addEventListener('keyup', keyboard, false)
    listenWindow.addEventListener('touchmove', touchMove, { passive: false })

    this._disposables.push(() => {
      target.removeEventListener('pointerdown', start)
      listenWindow.removeEventListener('pointermove', move)
      listenWindow.removeEventListener('pointerup', end)
      listenWindow.removeEventListener('pointercancel', end)
      listenWindow.removeEventListener('keydown', keyboard, false)
      listenWindow.removeEventListener('keyup', keyboard, false)
      listenWindow.removeEventListener('touchmove', touchMove)
    })

    this._elements = indexSvgElements(this.el, this._opStack.length > 0)
    this.model.onSelected(this.el)
    this._emitter.emit('mounted')
  }

  unmount(): void {
    this.cancel()
    this.model.onUnselected()
    this._disposables.forEach(fn => fn())
    this._disposables.length = 0
    this._elements.length = 0
    this.el = null

    this._emitter.emit('unmounted')
  }

  on<K extends keyof EventsMap>(type: K, fn: EventsMap[K]): () => void {
    return this._emitter.on(type, fn)
  }

  undo(): boolean {
    if (!this.canUndo() || this.drawing)
      return false
    this._opStack[--this._opIndex].undo()
    this.model.onSelected(this.el)
    this._emitter.emit('changed')
    return true
  }

  redo(): boolean {
    if (!this.canRedo() || this.drawing)
      return false
    this._opStack[this._opIndex++].redo()
    this.model.onSelected(this.el)
    this._emitter.emit('changed')
    return true
  }

  canRedo(): boolean {
    return this._opIndex < this._opStack.length
  }

  canUndo(): boolean {
    return this._opIndex > 0
  }

  private eventMove(event: PointerEvent): void {
    if (!this.acceptsInput(event) || !this.drawing)
      return

    if (this.model._eventMove(event)) {
      event.stopPropagation()
      event.preventDefault()
      this._emitter.emit('changed')
    }
  }

  private eventStart(event: PointerEvent): void {
    if (!this.acceptsInput(event))
      return
    event.stopPropagation()
    event.preventDefault()
    this.cancel()
    this.drawing = true
    this._originalPointerId = event.pointerId
    this._emitter.emit('start')
    if (!this.drawing || !this.el)
      return
    this._currentNode = this.model._eventDown(event)
    if (this._currentNode && this.mode !== 'eraseLine')
      this.el!.appendChild(this._currentNode)
    this._emitter.emit('changed')
  }

  private eventEnd(event: PointerEvent): void {
    if (!this.drawing || event.pointerId !== this._originalPointerId)
      return
    const result = this.model._eventUp(event)
    if (!result) {
      this.cancel()
    }
    else if (result === true) {
      const el = this._currentNode
      if (el) {
        this._appendNode(el)
        this.commit({
          undo: () => this._removeNode(el),
          redo: () => this._restoreNode(el),
        })
      }
    }
    else {
      this.commit(result)
    }
    this.drawing = false
    this._emitter.emit('end')
    this._emitter.emit('changed')
    this._originalPointerId = null
  }

  private touchMove(event: TouchEvent): void {
    const touches = Array.from(event.touches)
    /**
     * If you use an apple pencil on iPadOS and have "Scribble" enabled, you need to cancel the move event,
     * otherwise drauu will only register every second stroke.
     */
    if (touches.some(touch => touch.touchType === 'stylus' && touch.identifier === this._originalPointerId)) {
      event.preventDefault()
    }
  }

  private acceptsInput(event: PointerEvent): boolean {
    return (!this.options.acceptsInputTypes || (this.options.acceptsInputTypes as readonly string[]).includes(event.pointerType))
      && !(this._originalPointerId !== null && this._originalPointerId !== event.pointerId)
  }

  private eventKeyboard(event: KeyboardEvent): void {
    if (this.shiftPressed === event.shiftKey && this.altPressed === event.altKey)
      return
    this.shiftPressed = event.shiftKey
    this.altPressed = event.altKey
    // redraw
    if (this.drawing && this.model.point && this.model.onMove(this.model.point))
      this._emitter.emit('changed')
  }

  private commit(op: Operation): void {
    this._opStack.length = this._opIndex
    this._opStack.push(op)
    this._opIndex++

    const node = this._currentNode
    this._currentNode = undefined
    this._emitter.emit('committed', node)
  }

  clear(): void {
    this.cancel()
    this._opStack.length = 0
    this._opIndex = 0
    this._elements = []
    if (this.el)
      this.el.innerHTML = ''
    this.model.onSelected(this.el)
    this._emitter.emit('changed')
  }

  cancel(): void {
    let canceled = false
    if (this._currentNode) {
      this._currentNode.remove()
      this._currentNode = undefined
      canceled = true
    }
    this.model.el = null
    if (this.mode === 'eraseLine' && this.drawing) {
      const op = (this.model as EraserModel).onEnd()
      if (op) {
        op.undo()
        this.model.onSelected(this.el)
        canceled = true
      }
    }
    this.drawing = false
    this._originalPointerId = null
    if (canceled) {
      this._emitter.emit('canceled')
      if (this.el)
        this._emitter.emit('changed')
    }
  }

  dump(): string {
    return this.el!.innerHTML
  }

  load(svg: string): void {
    this.clear()
    if (!this.el)
      return
    this.el.innerHTML = svg
    this._elements = indexSvgElements(this.el)
    this.model.onSelected(this.el)
    this._emitter.emit('changed')
  }

  /**
   * @internal
   */
  _appendNode(node: SVGElement): void {
    const last = this._elements.at(-1)
    if (last)
      last.after(node)
    else
      this.el!.append(node)
    const index = this._elements.push(node) - 1
    node.dataset.drauu_index = index.toString()
  }

  /**
   * @internal
   */
  _removeNode(node: SVGElement): void {
    node.remove()
    this._elements[+node.dataset.drauu_index!] = null
  }

  /**
   * @internal
   */
  _restoreNode(node: SVGElement): void {
    const index = +node.dataset.drauu_index!
    this._elements[index] = node
    for (let i = index - 1; i >= 0; i--) {
      const last = this._elements[i]
      if (last) {
        last.after(node)
        return
      }
    }
    this.el!.prepend(node)
  }
}

export function createDrauu(options?: Options): Drauu {
  return new Drauu(options)
}
