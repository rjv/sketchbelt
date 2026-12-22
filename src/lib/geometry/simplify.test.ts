import { describe, expect, it } from 'vitest'
import type { Point } from '../view/viewport'
import { distance, isValidPolygon, signedArea } from './polygon'
import { freehandToPolygon, freehandTolerance, simplifyPolygon, smoothLoop } from './simplify'

/** Sample points along the perimeter of a closed polygon every `step` units. */
function samplePerimeter(corners: readonly Point[], step: number): Point[] {
  const out: Point[] = []
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]
    const b = corners[(i + 1) % corners.length]
    const count = Math.max(1, Math.round(distance(a, b) / step))
    for (let j = 0; j < count; j++) {
      const t = j / count
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    }
  }
  return out
}

function circle(cx: number, cy: number, r: number, count: number, wobble = 0): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2
    const dr = wobble ? Math.sin(i * 17) * wobble : 0
    return { x: cx + Math.cos(angle) * (r + dr), y: cy + Math.sin(angle) * (r + dr) }
  })
}

describe('smoothLoop', () => {
  it('reduces high-frequency jitter around a loop', () => {
    const noisy = circle(100, 100, 80, 80, 4)
    const smoothed = smoothLoop(noisy, 2)
    expect(smoothed).toHaveLength(noisy.length)

    const maxError = (pts: Point[]) => Math.max(...pts.map((p) => Math.abs(distance(p, { x: 100, y: 100 }) - 80)))
    expect(maxError(smoothed)).toBeLessThan(maxError(noisy) * 0.6)
  })

  it('does not yank endpoints across a long closing gap', () => {
    // Three sides of a 100x100 square, leaving the closing edge open (100px gap).
    const open = [
      ...Array.from({ length: 20 }, (_, i) => ({ x: i * 5, y: 0 })),
      ...Array.from({ length: 20 }, (_, i) => ({ x: 100, y: i * 5 })),
      ...Array.from({ length: 21 }, (_, i) => ({ x: 100 - i * 5, y: 100 })),
    ]
    const smoothed = smoothLoop(open, 2)
    // Start (0,0) and end (0,100) stay near their corners instead of jumping ~25px inward.
    expect(distance(smoothed[0], { x: 0, y: 0 })).toBeLessThan(3)
    expect(distance(smoothed[smoothed.length - 1], { x: 0, y: 100 })).toBeLessThan(3)
  })

  it('returns copies untouched for tiny loops or zero passes', () => {
    const pair = [{ x: 0, y: 0 }, { x: 10, y: 0 }]
    expect(smoothLoop(pair, 2)).toEqual(pair)
    const tri = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 10 }]
    expect(smoothLoop(tri, 0)).toEqual(tri)
  })
})

describe('simplifyPolygon', () => {
  it('reduces a densely sampled square to 4 corners regardless of start point', () => {
    const corners = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ]
    const dense = samplePerimeter(corners, 4)
    // Rotate so the loop starts in the middle of an edge, not at a corner.
    const rotated = [...dense.slice(12), ...dense.slice(0, 12)]

    const simplified = simplifyPolygon(rotated, 2)
    expect(simplified).toHaveLength(4)
    expect(Math.abs(signedArea(simplified))).toBeCloseTo(10000, 1)
  })

  it('preserves concave shapes like an L', () => {
    const ell = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 50 },
      { x: 100, y: 50 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ]
    const dense = samplePerimeter(ell, 5)
    const simplified = simplifyPolygon(dense, 2)
    expect(simplified).toHaveLength(6)
    expect(Math.abs(signedArea(simplified))).toBeCloseTo(7500, 1)
  })

  it('simplifies a circle into fewer corners as tolerance increases', () => {
    const pts = circle(0, 0, 100, 120)
    const fine = simplifyPolygon(pts, 2)
    const medium = simplifyPolygon(pts, 8)
    const coarse = simplifyPolygon(pts, 35)

    expect(fine.length).toBeGreaterThan(medium.length)
    expect(medium.length).toBeGreaterThan(coarse.length)
    expect(medium.length).toBeGreaterThanOrEqual(6)
    expect(medium.length).toBeLessThanOrEqual(12)
    expect(coarse.length).toBeGreaterThanOrEqual(4)
  })

  it('collapses a back-and-forth line to fewer than 3 points', () => {
    const line = [
      ...Array.from({ length: 20 }, (_, i) => ({ x: i * 5, y: 0 })),
      ...Array.from({ length: 20 }, (_, i) => ({ x: 95 - i * 5, y: 0.5 })),
    ]
    expect(simplifyPolygon(line, 2).length).toBeLessThan(3)
  })

  it('handles large outlines (e.g. magic wand boundaries) without stack overflow', () => {
    const huge = circle(1000, 1000, 600, 6000)
    const simplified = simplifyPolygon(huge, 12)
    expect(simplified.length).toBeGreaterThanOrEqual(8)
    expect(simplified.length).toBeLessThanOrEqual(24)
  })
})

describe('freehandToPolygon', () => {
  it('turns a rough hand-drawn loop into a tidy clockwise polygon', () => {
    // Anticlockwise noisy loop around a 200px circle.
    const rough = circle(200, 200, 100, 140, 3.5).reverse()
    const tol = freehandTolerance(rough, 1, false)
    const poly = freehandToPolygon(rough, tol)

    expect(isValidPolygon(poly)).toBe(true)
    expect(signedArea(poly)).toBeGreaterThan(0) // clockwise
    expect(poly.length).toBeGreaterThanOrEqual(6)
    expect(poly.length).toBeLessThanOrEqual(16)
    // Area stays close to the true circle (pi * 100^2 ≈ 31416).
    expect(signedArea(poly)).toBeGreaterThan(25000)
    expect(signedArea(poly)).toBeLessThan(35000)
  })

  it('closes a rough hand-drawn rectangle into ~4 clean corners', () => {
    const rect = [
      { x: 50, y: 50 },
      { x: 250, y: 50 },
      { x: 250, y: 180 },
      { x: 50, y: 180 },
    ]
    // Sample densely with subtle hand wobble, stopping 20px short of the start.
    const rough = samplePerimeter(rect, 4)
      .slice(0, -5)
      .map((p, i) => ({ x: p.x + Math.sin(i * 3) * 2, y: p.y + Math.cos(i * 5) * 2 }))
    const poly = freehandToPolygon(rough, freehandTolerance(rough, 1, false))

    expect(isValidPolygon(poly)).toBe(true)
    expect(signedArea(poly)).toBeGreaterThan(0)
    expect(poly.length).toBeGreaterThanOrEqual(4)
    expect(poly.length).toBeLessThanOrEqual(5)
    expect(signedArea(poly)).toBeGreaterThan(23000)
    expect(signedArea(poly)).toBeLessThan(29000)
  })

  it('rejects tiny or degenerate strokes', () => {
    const tiny = circle(50, 50, 2, 16)
    const poly = freehandToPolygon(tiny, freehandTolerance(tiny, 1, false))
    expect(isValidPolygon(poly)).toBe(false)

    const flat = Array.from({ length: 20 }, (_, i) => ({ x: i * 10, y: 5 }))
    expect(isValidPolygon(freehandToPolygon(flat, 5))).toBe(false)
  })

  it('scales tolerance inversely with zoom', () => {
    const small = circle(50, 50, 10, 40)
    expect(freehandTolerance(small, 2)).toBeLessThan(freehandTolerance(small, 1))
    expect(freehandTolerance(small, 1, true)).toBeGreaterThan(freehandTolerance(small, 1, false))
  })
})
