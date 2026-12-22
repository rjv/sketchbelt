import type { Point } from '../view/viewport'

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/**
 * Shoelace area. With y pointing down (screen/photo coordinates),
 * a positive result means the points run clockwise on screen.
 */
export function signedArea(points: readonly Point[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    sum += a.x * b.y - b.x * a.y
  }
  return sum / 2
}

/**
 * Prepare a drawn outline for storage: drop points that repeat the previous one
 * (including a last point equal to the first), and make the winding clockwise so
 * overlapping shapes on one layer fill as a single colour.
 */
export function cleanPolygon(points: readonly Point[], epsilon = 0.5): Point[] {
  const out: Point[] = []
  for (const p of points) {
    if (out.length === 0 || distance(out[out.length - 1], p) > epsilon) out.push({ x: p.x, y: p.y })
  }
  while (out.length > 1 && distance(out[0], out[out.length - 1]) <= epsilon) out.pop()
  return signedArea(out) < 0 ? out.reverse() : out
}

/** A closed polygon worth keeping: at least 3 corners and some area. */
export function isValidPolygon(points: readonly Point[], minArea = 1): boolean {
  return points.length >= 3 && Math.abs(signedArea(points)) >= minArea
}

/** Whether a point is inside a polygon, by the nonzero winding rule (the same one the canvas fills with). */
export function containsPoint(points: readonly Point[], p: Point): boolean {
  let winding = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    const side = (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y)
    if (a.y <= p.y && b.y > p.y && side > 0) winding++
    else if (a.y > p.y && b.y <= p.y && side < 0) winding--
  }
  return winding !== 0
}

/** Distance from a point to a line segment `a`–`b`. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length2 = dx * dx + dy * dy
  const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2))
  return distance(p, { x: a.x + t * dx, y: a.y + t * dy })
}

/** Distance from a point to the nearest edge of a polygon. */
export function distanceToOutline(points: readonly Point[], p: Point): number {
  let nearest = Infinity
  for (let i = 0; i < points.length; i++) {
    nearest = Math.min(nearest, distanceToSegment(p, points[i], points[(i + 1) % points.length]))
  }
  return nearest
}
