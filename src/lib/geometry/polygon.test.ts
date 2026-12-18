import { describe, expect, it } from 'vitest'
import { cleanPolygon, isValidPolygon, signedArea } from './polygon'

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
