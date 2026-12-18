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
