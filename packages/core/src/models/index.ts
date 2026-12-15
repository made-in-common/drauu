import type { Drauu } from '../drauu'
import type { DrawingMode } from '../types'

import { DrawModel } from './draw'
import { EllipseModel } from './ellipse'
import { EraserModel } from './eraser'
import { LineModel } from './line'
import { RectModel } from './rect'
import { StylusModel } from './stylus'

export type DrauuModel = DrawModel | StylusModel | LineModel | RectModel | EllipseModel | EraserModel

export function createModels(drauu: Drauu): Record<DrawingMode, DrauuModel> {
  return {
    draw: new DrawModel(drauu),
    stylus: new StylusModel(drauu),
    line: new LineModel(drauu),
    rectangle: new RectModel(drauu),
    ellipse: new EllipseModel(drauu),
    eraseLine: new EraserModel(drauu),
  }
}

export { DrawModel, EllipseModel, EraserModel, LineModel, RectModel, StylusModel }
