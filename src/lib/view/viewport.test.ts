import { describe, expect, it } from 'vitest'
import {
  fitView,
  keepInView,
  panBy,
  pinch,
  scaleLimits,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type View,
} from './viewport'

const wide = { min: 0.01, max: 100 }

describe('worldToScreen / screenToWorld', () => {
  it('are inverses', () => {
    const view: View = { scale: 2.5, x: 40, y: -12 }
    const p = { x: 123, y: 456 }
    const back = screenToWorld(view, worldToScreen(view, p))
    expect(back.x).toBeCloseTo(p.x)
    expect(back.y).toBeCloseTo(p.y)
  })
})

describe('fitView', () => {
  it('fits a landscape photo to the viewport width and centres it vertically', () => {
    const view = fitView({ width: 2000, height: 1000 }, { width: 1032, height: 800 }, 16)
    expect(view.scale).toBeCloseTo(0.5)
    expect(view.x).toBeCloseTo(16)
    expect(view.y).toBeCloseTo((800 - 500) / 2)
  })

  it('fits a portrait photo to the viewport height', () => {
    const view = fitView({ width: 1000, height: 2000 }, { width: 800, height: 1032 }, 16)
    expect(view.scale).toBeCloseTo(0.5)
    expect(view.y).toBeCloseTo(16)
  })
})

describe('scaleLimits', () => {
  it('allows zooming out to half the fitted size and in to at least 8x', () => {
    const limits = scaleLimits({ width: 2000, height: 1000 }, { width: 1032, height: 800 })
    expect(limits.min).toBeCloseTo(0.25)
    expect(limits.max).toBe(8)
  })
})

describe('zoomAt', () => {
  it('keeps the photo point under the cursor fixed', () => {
    const view: View = { scale: 1, x: 10, y: 20 }
    const at = { x: 300, y: 200 }
    const before = screenToWorld(view, at)
    const zoomed = zoomAt(view, at, 2, wide)
    expect(zoomed.scale).toBe(2)
    const after = worldToScreen(zoomed, before)
    expect(after.x).toBeCloseTo(at.x)
    expect(after.y).toBeCloseTo(at.y)
  })

  it('clamps the scale and still keeps the anchor fixed', () => {
    const view: View = { scale: 1, x: 0, y: 0 }
    const at = { x: 100, y: 100 }
    const zoomed = zoomAt(view, at, 10, { min: 0.5, max: 3 })
    expect(zoomed.scale).toBe(3)
    const after = worldToScreen(zoomed, screenToWorld(view, at))
    expect(after.x).toBeCloseTo(100)
  })
})

describe('panBy', () => {
  it('moves the offset only', () => {
    expect(panBy({ scale: 2, x: 1, y: 2 }, 5, -3)).toEqual({ scale: 2, x: 6, y: -1 })
  })
})

describe('pinch', () => {
  it('spreading fingers apart zooms around their midpoint', () => {
    const view: View = { scale: 1, x: 0, y: 0 }
    const next = pinch(view, { x: 90, y: 100 }, { x: 110, y: 100 }, { x: 80, y: 100 }, { x: 120, y: 100 }, wide)
    expect(next.scale).toBeCloseTo(2)
    // The photo point that was under the midpoint (100,100) stays there.
    const p = worldToScreen(next, { x: 100, y: 100 })
    expect(p.x).toBeCloseTo(100)
    expect(p.y).toBeCloseTo(100)
  })

  it('moving both fingers together pans without zooming', () => {
    const view: View = { scale: 1.5, x: 0, y: 0 }
    const next = pinch(view, { x: 0, y: 0 }, { x: 50, y: 0 }, { x: 10, y: 20 }, { x: 60, y: 20 }, wide)
    expect(next.scale).toBeCloseTo(1.5)
    expect(next.x).toBeCloseTo(10)
    expect(next.y).toBeCloseTo(20)
  })

  it('ignores zoom when both fingers start on the same point', () => {
    const view: View = { scale: 1, x: 0, y: 0 }
    const next = pinch(view, { x: 5, y: 5 }, { x: 5, y: 5 }, { x: 0, y: 0 }, { x: 30, y: 0 }, wide)
    expect(next.scale).toBe(1)
  })
})

describe('keepInView', () => {
  const photo = { width: 1000, height: 1000 }
  const viewport = { width: 800, height: 600 }

  it('leaves a view alone when the photo is visible', () => {
    const view: View = { scale: 0.5, x: 100, y: 50 }
    expect(keepInView(view, photo, viewport)).toEqual(view)
  })

  it('pulls a photo dragged off the right edge back into view', () => {
    const view = keepInView({ scale: 0.5, x: 5000, y: 50 }, photo, viewport, 64)
    expect(view.x).toBe(800 - 64)
  })

  it('pulls a photo dragged off the top back into view', () => {
    const view = keepInView({ scale: 0.5, x: 0, y: -5000 }, photo, viewport, 64)
    expect(view.y).toBe(64 - 500)
  })
})
