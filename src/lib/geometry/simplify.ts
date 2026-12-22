import type { Point } from '../view/viewport'
import { cleanPolygon, distance, distanceToSegment } from './polygon'

/** Drop points closer than `minStep` to the previous kept point (or to the first, at the end). */
function thinLoop(points: readonly Point[], minStep: number): Point[] {
  if (minStep <= 0) return points.map((p) => ({ x: p.x, y: p.y }))
  const out: Point[] = []
  for (const p of points) {
    if (out.length === 0 || distance(out[out.length - 1], p) >= minStep) out.push({ x: p.x, y: p.y })
  }
  while (out.length > 1 && distance(out[0], out[out.length - 1]) < minStep) out.pop()
  return out
}

/**
 * Smooth a closed outline to reduce hand jitter or pixel stair-stepping.
 *
 * Uses a 1-2-1 average along the two incident edges, clamped to the shorter edge
 * length so points next to a long closing gap aren't pulled across it.
 */
export function smoothLoop(points: readonly Point[], passes = 2): Point[] {
  let cur = points.map((p) => ({ x: p.x, y: p.y }))
  if (cur.length < 3 || passes <= 0) return cur

  const n = cur.length
  for (let pass = 0; pass < passes; pass++) {
    const next: Point[] = new Array(n)
    for (let i = 0; i < n; i++) {
      const prev = cur[(i - 1 + n) % n]
      const curr = cur[i]
      const nxt = cur[(i + 1) % n]
      const dPrev = distance(curr, prev)
      const dNext = distance(curr, nxt)
      const d = Math.min(dPrev, dNext)
      if (d === 0) {
        next[i] = { x: curr.x, y: curr.y }
        continue
      }
      const ax = curr.x + ((prev.x - curr.x) * d) / dPrev
      const ay = curr.y + ((prev.y - curr.y) * d) / dPrev
      const bx = curr.x + ((nxt.x - curr.x) * d) / dNext
      const by = curr.y + ((nxt.y - curr.y) * d) / dNext
      next[i] = {
        x: 0.25 * ax + 0.5 * curr.x + 0.25 * bx,
        y: 0.25 * ay + 0.5 * curr.y + 0.25 * by,
      }
    }
    cur = next
  }
  return cur
}

/** Open-polyline Ramer–Douglas–Peucker simplification (iterative, so large outlines don't blow the stack). */
function rdpChain(chain: readonly Point[], tolerance: number): Point[] {
  const n = chain.length
  if (n <= 2) return chain.map((p) => ({ x: p.x, y: p.y }))

  const keep = new Uint8Array(n)
  keep[0] = 1
  keep[n - 1] = 1
  const stack: [number, number][] = [[0, n - 1]]

  while (stack.length > 0) {
    const [start, end] = stack.pop()!
    if (end - start <= 1) continue
    const a = chain[start]
    const b = chain[end]
    let maxDist = -1
    let furthest = -1
    for (let i = start + 1; i < end; i++) {
      const d = distanceToSegment(chain[i], a, b)
      if (d > maxDist) {
        maxDist = d
        furthest = i
      }
    }
    if (maxDist > tolerance && furthest > 0) {
      keep[furthest] = 1
      stack.push([start, furthest], [furthest, end])
    }
  }

  const out: Point[] = []
  for (let i = 0; i < n; i++) {
    if (keep[i]) out.push({ x: chain[i].x, y: chain[i].y })
  }
  return out
}

function farthestIndex(points: readonly Point[], from: Point): number {
  let best = 0
  let bestDist2 = -1
  for (let i = 0; i < points.length; i++) {
    const dx = points[i].x - from.x
    const dy = points[i].y - from.y
    const d2 = dx * dx + dy * dy
    if (d2 > bestDist2) {
      bestDist2 = d2
      best = i
    }
  }
  return best
}

function sliceCyclic(points: readonly Point[], from: number, to: number): Point[] {
  const n = points.length
  const out: Point[] = []
  let i = from
  while (true) {
    out.push(points[i])
    if (i === to) break
    i = (i + 1) % n
  }
  return out
}

/**
 * Simplify a closed polygon outline with Ramer–Douglas–Peucker.
 *
 * Splits the loop at two farthest points before running RDP so the result does
 * not depend on where the outline happened to start or end. Shared between the
 * freehand tool and the magic wand.
 */
export function simplifyPolygon(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 3 || tolerance <= 0) return points.map((p) => ({ x: p.x, y: p.y }))

  const a = farthestIndex(points, points[0])
  const b = farthestIndex(points, points[a])
  if (a === b) return [{ x: points[0].x, y: points[0].y }]

  const first = rdpChain(sliceCyclic(points, a, b), tolerance)
  const second = rdpChain(sliceCyclic(points, b, a), tolerance)
  let out = [...first.slice(0, -1), ...second.slice(0, -1)]

  // Drop any near-collinear corner left at the split points.
  for (let pass = 0; pass < 2 && out.length > 3; pass++) {
    const next: Point[] = []
    let removed = false
    const n = out.length
    for (let i = 0; i < n; i++) {
      const remaining = next.length + (n - i)
      const prev = next.length > 0 ? next[next.length - 1] : out[n - 1]
      const nxt = i + 1 < n ? out[i + 1] : next[0]
      if (remaining > 3 && nxt && distanceToSegment(out[i], prev, nxt) <= tolerance) {
        removed = true
        continue
      }
      next.push(out[i])
    }
    out = next
    if (!removed) break
  }

  return out
}

/**
 * Simplification tolerance (in photo pixels) for a freehand stroke: scales with
 * the current zoom so jitter is judged in screen pixels, and gently with the
 * stroke's overall size so large sweeping curves stay tidy.
 */
export function freehandTolerance(stroke: readonly Point[], viewScale: number, coarse = false): number {
  const screenPx = coarse ? 8 : 6
  const base = screenPx / Math.max(viewScale, 1e-6)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of stroke) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  const diagonal = stroke.length > 1 ? Math.hypot(maxX - minX, maxY - minY) : 0
  return Math.max(base, diagonal * 0.015)
}

/** Turn a raw freehand stroke into a smoothed, simplified, clockwise polygon. */
export function freehandToPolygon(stroke: readonly Point[], tolerance: number): Point[] {
  if (stroke.length < 3) return []
  const thinned = thinLoop(stroke, Math.max(0.5, tolerance * 0.35))
  if (thinned.length < 3) return []
  const smoothed = smoothLoop(thinned, 2)
  const simplified = simplifyPolygon(smoothed, tolerance)
  return cleanPolygon(simplified)
}
