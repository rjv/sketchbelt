import { describe, expect, it } from 'vitest'
import { cleanPolygon, containsPoint, distanceToOutline, isValidPolygon, signedArea } from './polygon'

const square = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
]

describe('signedArea', () => {
  it('is positive for clockwise-on-screen points', () => {
    expect(signedArea(square)).toBe(100)
  })

  it('is negative when reversed', () => {
    expect(signedArea([...square].reverse())).toBe(-100)
  })
})

describe('cleanPolygon', () => {
  it('makes anticlockwise outlines clockwise', () => {
    expect(signedArea(cleanPolygon([...square].reverse()))).toBe(100)
  })

  it('drops repeated points and a closing duplicate', () => {
    const messy = [square[0], square[0], square[1], square[2], { x: 10.1, y: 10 }, square[3], { x: 0, y: 0 }]
    expect(cleanPolygon(messy)).toEqual(square)
  })
})

describe('isValidPolygon', () => {
  it('accepts a real shape', () => {
    expect(isValidPolygon(square)).toBe(true)
  })

  it('rejects too few points and zero-area shapes', () => {
    expect(isValidPolygon(square.slice(0, 2))).toBe(false)
    expect(isValidPolygon([{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 10 }])).toBe(false)
  })
})

/** An L shape: the top-right quarter of the 10x10 square is missing. */
const ell = [[0, 0], [5, 0], [5, 5], [10, 5], [10, 10], [0, 10]].map(([x, y]) => ({ x, y }))

describe('containsPoint', () => {
  it('handles concave shapes, in either winding', () => {
    for (const points of [ell, [...ell].reverse()]) {
      expect(containsPoint(points, { x: 2, y: 2 })).toBe(true)
      expect(containsPoint(points, { x: 8, y: 8 })).toBe(true)
      expect(containsPoint(points, { x: 8, y: 2 })).toBe(false)
      expect(containsPoint(points, { x: -1, y: 5 })).toBe(false)
    }
  })

  it('counts the doubly wound middle of a star as inside, as the canvas fills it', () => {
    const star = [0, 2, 4, 1, 3].map((i) => ({
      x: Math.sin((i * 2 * Math.PI) / 5),
      y: -Math.cos((i * 2 * Math.PI) / 5),
    }))
    expect(containsPoint(star, { x: 0, y: 0 })).toBe(true)
  })
})

describe('distanceToOutline', () => {
  it('measures to the nearest edge or corner, including the closing edge', () => {
    expect(distanceToOutline(ell, { x: -3, y: 5 })).toBe(3)
    expect(distanceToOutline(ell, { x: 13, y: 14 })).toBe(5)
  })
})
