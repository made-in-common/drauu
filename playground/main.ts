import type { DrawingMode } from 'drauu'
import { createDrauu } from 'drauu'
import '@unocss/reset/tailwind.css'
import 'virtual:uno.css'
import './style.css'

type LineStyle = 'solid' | 'dashed' | 'dotted'

interface ModeOption {
  el: HTMLElement
  key: string
  mode: DrawingMode
  arrowEnd?: boolean
}

const drauu = createDrauu({
  el: '#svg',
  brush: {
    color: '#000',
    size: 3,
  },
  // acceptsInputTypes: ['pen'],
})

const sizeEl = document.getElementById('size')! as HTMLInputElement
let lineStyle: LineStyle = 'solid'

function updateDasharray(): void {
  const { size } = drauu.brush
  if (lineStyle === 'dashed')
    drauu.brush.dasharray = `${size * 3} ${size * 3}`
  else if (lineStyle === 'dotted')
    drauu.brush.dasharray = `0.1 ${size * 2.5}`
  else
    drauu.brush.dasharray = undefined
}

function setSize(size: number): void {
  drauu.brush.size = Math.min(10, Math.max(1, size))
  sizeEl.value = `${drauu.brush.size}`
  updateDasharray()
}

sizeEl.value = `${drauu.brush.size}`
sizeEl.addEventListener('input', () => setSize(+sizeEl.value))

const modes: ModeOption[] = [
  {
    el: document.getElementById('m-stylus')!,
    key: 's',
    mode: 'stylus',
  },
  {
    el: document.getElementById('m-eraser')!,
    key: 'x',
    mode: 'eraseLine',
  },
  {
    el: document.getElementById('m-draw')!,
    key: 'd',
    mode: 'draw',
  },
  {
    el: document.getElementById('m-line')!,
    key: 'l',
    mode: 'line',
  },
  {
    el: document.getElementById('m-arrow')!,
    key: 'a',
    mode: 'line',
    arrowEnd: true,
  },
  {
    el: document.getElementById('m-rect')!,
    key: 'r',
    mode: 'rectangle',
  },
  {
    el: document.getElementById('m-ellipse')!,
    key: 'e',
    mode: 'ellipse',
  },
]

function selectMode(target: ModeOption): void {
  modes.forEach(({ el }) => el.classList.remove('active'))
  target.el.classList.add('active')
  drauu.brush.arrowEnd = !!target.arrowEnd
  drauu.mode = target.mode
}

modes.forEach((item) => {
  item.el.addEventListener('click', () => selectMode(item))
})

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement))
    return false
  return target.isContentEditable
    || target.tagName === 'TEXTAREA'
    || target.tagName === 'SELECT'
    || (target instanceof HTMLInputElement && target.type !== 'range')
}

function handleHistoryShortcut(e: KeyboardEvent, key: string): void {
  if (key === 'z') {
    e.preventDefault()
    if (e.shiftKey)
      drauu.redo()
    else
      drauu.undo()
  }
  else if (key === 'y' && !e.shiftKey) {
    e.preventDefault()
    drauu.redo()
  }
}

window.addEventListener('keydown', (e) => {
  if (e.isComposing || isTypingTarget(e.target) || e.altKey)
    return

  const key = e.key.toLowerCase()

  if (e.ctrlKey || e.metaKey) {
    handleHistoryShortcut(e, key)
    return
  }

  if (e.key === '+' || e.key === '=') {
    setSize(drauu.brush.size + 0.5)
    return
  }
  if (e.key === '-' || e.key === '_') {
    setSize(drauu.brush.size - 0.5)
    return
  }

  if (e.shiftKey)
    return

  const matchedMode = modes.find(m => m.key === key)
  if (matchedMode)
    selectMode(matchedMode)
  else if (key === 'c')
    drauu.clear()
})

document.getElementById('undo')?.addEventListener('click', () => drauu.undo())
document.getElementById('redo')?.addEventListener('click', () => drauu.redo())
document.getElementById('clear')?.addEventListener('click', () => drauu.clear())
document.getElementById('download')?.addEventListener('click', () => {
  drauu.el!.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const data = drauu.el!.outerHTML || ''
  const blob = new Blob([data], { type: 'image/svg+xml' })
  const url = window.URL.createObjectURL(blob)
  const elem = window.document.createElement('a')
  elem.href = url
  elem.download = 'drauu.svg'
  document.body.appendChild(elem)
  elem.click()
  document.body.removeChild(elem)
  window.URL.revokeObjectURL(url)
})

const lines: { el: HTMLElement, style: LineStyle }[] = [
  {
    el: document.getElementById('l-solid')!,
    style: 'solid',
  },
  {
    el: document.getElementById('l-dashed')!,
    style: 'dashed',
  },
  {
    el: document.getElementById('l-dotted')!,
    style: 'dotted',
  },
]

lines.forEach(({ el, style }) => {
  el.addEventListener('click', () => {
    lines.forEach(({ el }) => el.classList.remove('active'))
    el.classList.add('active')
    lineStyle = style
    updateDasharray()
  })
})

const colors = Array.from(document.querySelectorAll('[data-color]'))
colors
  .forEach((i) => {
    i.addEventListener('click', () => {
      colors.forEach(i => i.classList.remove('active'))
      i.classList.add('active')
      drauu.brush.color = (i as HTMLElement).dataset.color!
    })
  })
