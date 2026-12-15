import { describe, expect, it } from 'vitest'
import {
  createDrauu,
  Drauu,
  DrawModel,
  EllipseModel,
  EraserModel,
  LineModel,
  RectModel,
  StylusModel,
} from './index'

describe('drauu package re-exports', () => {
  it('re-exports core runtime API', () => {
    expect(typeof createDrauu).toBe('function')
    expect(typeof Drauu).toBe('function')
    expect(typeof DrawModel).toBe('function')
    expect(typeof EllipseModel).toBe('function')
    expect(typeof EraserModel).toBe('function')
    expect(typeof LineModel).toBe('function')
    expect(typeof RectModel).toBe('function')
    expect(typeof StylusModel).toBe('function')
  })
})
