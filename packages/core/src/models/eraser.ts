import type { Operation, Point } from '../types'
import { BaseModel } from './base'

interface LineSegment {
  x1: number
  x2: number
  y1: number
  y2: number
}

export interface EraserPathFragment extends LineSegment {
  segment: number
  element: SVGElement
}

function isSVGGeometryElement(el: Element): el is SVGGeometryElement {
  return 'getTotalLength' in el && typeof el.getTotalLength === 'function'
}

export class EraserModel extends BaseModel<SVGRectElement> {
  svgPointPrevious?: DOMPoint
  svgPointCurrent?: DOMPoint

  pathSubFactor = 20
  pathFragments: EraserPathFragment[] = []

  private _erased: SVGElement[] = []

  onSelected(el: SVGSVGElement | null): void {
    this.pathFragments = []
    if (el)
      this.collectPathFragments(el.children)
  }

  onUnselected(): void {
    this.pathFragments = []
    this.svgPointPrevious = undefined
    this.svgPointCurrent = undefined
    this._erased = []
  }

  override onStart(point: Point): undefined {
    this._erased = []
    this.svgPointPrevious = this.svgElement!.createSVGPoint()
    this.svgPointPrevious.x = point.x
    this.svgPointPrevious.y = point.y
    return undefined
  }

  override onMove(point: Point): boolean {
    if (!this.svgPointPrevious)
      return false
    this.svgPointCurrent = this.svgElement!.createSVGPoint()
    this.svgPointCurrent.x = point.x
    this.svgPointCurrent.y = point.y
    const erased = this.checkAndEraseElement()
    this.svgPointPrevious = this.svgPointCurrent
    return erased
  }

  override onEnd(): Operation | undefined {
    this.svgPointPrevious = undefined
    this.svgPointCurrent = undefined
    const erased = this._erased
    this._erased = []
    if (!erased.length)
      return undefined
    return {
      undo: () => erased.forEach(v => this.drauu._restoreNode(v)),
      redo: () => erased.forEach(v => this.drauu._removeNode(v)),
    }
  }

  private collectPathFragments(children: HTMLCollection, element?: SVGElement): void {
    for (let i = 0; i < children.length; i++) {
      const ele = children[i]
      if (ele.tagName.toLowerCase() === 'defs')
        continue
      if (isSVGGeometryElement(ele))
        this.addGeometryFragments(ele, element || ele)
      else if (ele.children.length)
        this.collectPathFragments(ele.children, element || ele as SVGElement)
    }
  }

  private addGeometryFragments(geometry: SVGGeometryElement, element: SVGElement): void {
    try {
      const pathLength = geometry.getTotalLength()
      if (!pathLength)
        return
      for (let j = 0; j < this.pathSubFactor; j++) {
        const pos1 = geometry.getPointAtLength(pathLength * j / this.pathSubFactor)
        const pos2 = geometry.getPointAtLength(pathLength * (j + 1) / this.pathSubFactor)
        this.pathFragments.push({
          x1: pos1.x,
          x2: pos2.x,
          y1: pos1.y,
          y2: pos2.y,
          segment: j,
          element,
        })
      }
    }
    catch {
      // Ignore non-rendered or detached SVG elements
    }
  }

  private checkAndEraseElement(): boolean {
    if (!this.pathFragments.length || !this.svgPointPrevious || !this.svgPointCurrent)
      return false

    const line: LineSegment = {
      x1: this.svgPointPrevious.x,
      x2: this.svgPointCurrent.x,
      y1: this.svgPointPrevious.y,
      y2: this.svgPointCurrent.y,
    }

    let erased = false
    for (let i = 0; i < this.pathFragments.length; i++) {
      const segment = this.pathFragments[i]
      if (!this._erased.includes(segment.element) && this.lineLineIntersect(segment, line)) {
        this.drauu._removeNode(segment.element)
        this._erased.push(segment.element)
        erased = true
      }
    }

    if (erased)
      this.pathFragments = this.pathFragments.filter(v => !this._erased.includes(v.element))
    return erased
  }

  private lineLineIntersect(line1: LineSegment, line2: LineSegment): boolean {
    const x1 = line1.x1
    const x2 = line1.x2
    const x3 = line2.x1
    const x4 = line2.x2
    const y1 = line1.y1
    const y2 = line1.y2
    const y3 = line2.y1
    const y4 = line2.y2
    const pt_denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
    const pt_x_num = (x1 * y2 - y1 * x2) * (x3 - x4) - (x1 - x2) * (x3 * y4 - y3 * x4)
    const pt_y_num = (x1 * y2 - y1 * x2) * (y3 - y4) - (y1 - y2) * (x3 * y4 - y3 * x4)
    const btwn = (a: number, b1: number, b2: number): boolean => {
      if ((a >= b1) && (a <= b2))
        return true
      return (a >= b2) && (a <= b1)
    }
    if (pt_denom === 0) {
      return false
    }
    else {
      const pt = {
        x: pt_x_num / pt_denom,
        y: pt_y_num / pt_denom,
      }
      return btwn(pt.x, x1, x2) && btwn(pt.y, y1, y2) && btwn(pt.x, x3, x4) && btwn(pt.y, y3, y4)
    }
  }
}
