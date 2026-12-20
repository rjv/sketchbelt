import { describe, expect, it } from 'vitest'
import { handleAt, shapeHandles } from './handles'

const square = (size: number) => [
  { x: 0, y: 0 },
  { x: size, y: 0 },
  { x: size, y: size },
  { x: 0, y: size },
]

describe('shapeHandles', () => {
  it('has every corner and the midpoint of every edge, including the closing one', () => {
    const handles = shapeHandles(square(100), 10)
    expect(handles.filter((h) => h.kind === 'corner')).toHaveLength(4)
    expect(handles.filter((h) => h.kind === 'midpoint').map((h) => h.at)).toEqual([
      { x: 50, y: 0 },
      { x: 100, y: 50 },
      { x: 50, y: 100 },
      { x: 0, y: 50 },
    ])
  })

  it('leaves out midpoints on short edges', () => {
    expect(shapeHandles(square(20), 10).every((h) => h.kind === 'corner')).toBe(true)
  })
})

describe('handleAt', () => {
  it('finds corners and midpoints within reach', () => {
    expect(handleAt(square(100), { x: 106, y: -6 }, 10)).toMatchObject({ kind: 'corner', index: 1 })
    expect(handleAt(square(100), { x: -5, y: 52 }, 10)).toMatchObject({ kind: 'midpoint', index: 3 })
    expect(handleAt(square(100), { x: 25, y: 0 }, 10)).toBeNull()
  })

  it('picks the nearest when several are within reach', () => {
    expect(handleAt(square(50), { x: 14, y: -2 }, 20)).toMatchObject({ kind: 'midpoint', index: 0 })
    expect(handleAt(square(50), { x: 11, y: -2 }, 20)).toMatchObject({ kind: 'corner', index: 0 })
  })

  it('leaves the middle of a small shape free, but keeps the full reach outside it', () => {
    expect(handleAt(square(20), { x: 10, y: 10 }, 20)).toBeNull()
    expect(handleAt(square(20), { x: -10, y: -10 }, 20)).toMatchObject({ kind: 'corner', index: 0 })
  })
})
