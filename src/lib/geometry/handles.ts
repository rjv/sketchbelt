import type { Point } from '../view/viewport'
import { containsPoint, distance } from './polygon'

/** A grab point on a shape: one of its corners, or the midpoint of the edge after corner `index`. */
export interface Handle {
  kind: 'corner' | 'midpoint'
  index: number
  at: Point
}

/**
 * The handles of a shape. Edges too short to fit a midpoint handle between their
 * corners (relative to the touch `radius`) don't get one; zooming in brings it back.
 */
export function shapeHandles(points: readonly Point[], radius: number): Handle[] {
  const corners = points.map((at, index): Handle => ({ kind: 'corner', index, at }))
  const midpoints = points.flatMap((a, index): Handle[] => {
    const b = points[(index + 1) % points.length]
    if (distance(a, b) < radius * 2.5) return []
    return [{ kind: 'midpoint', index, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }]
  })
  return [...corners, ...midpoints]
}

/**
 * The nearest handle within `radius` of a point; corners win ties. Inside a small
 * shape the reach shrinks, so there's still room in the middle to drag the whole shape.
 */
export function handleAt(points: readonly Point[], p: Point, radius: number): Handle | null {
  let reach = radius
  if (containsPoint(points, p)) {
    const xs = points.map((c) => c.x)
    const ys = points.map((c) => c.y)
    const size = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
    reach = Math.min(radius, size / 4)
  }
  let best: Handle | null = null
  let nearest = Infinity
  for (const handle of shapeHandles(points, radius)) {
    const d = distance(handle.at, p)
    if (d <= reach && d < nearest) {
      best = handle
      nearest = d
    }
  }
  return best
}
