import { describe, expect, it } from 'vitest'
import { averageColor, type Pixels } from './sampleColor'

/** A 4×4 image: left half red, right half blue. */
function split(): Pixels {
  const width = 4
  const height = 4
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (x < 2) data[i] = 200
      else data[i + 2] = 100
      data[i + 3] = 255
    }
  }
  return { data, width, height }
}

describe('averageColor', () => {
  it('returns the exact pixel with radius 0', () => {
    expect(averageColor(split(), 0.5, 0.5, 0)).toEqual({ r: 200, g: 0, b: 0 })
  })

  it('averages across the edge', () => {
    // Centre (1,1), radius 1 → columns 0..2 → 2 red columns, 1 blue column.
    const c = averageColor(split(), 1, 1, 1)!
    expect(c.r).toBeCloseTo((200 * 2) / 3)
    expect(c.b).toBeCloseTo(100 / 3)
  })

  it('clips the sample square at the image edge', () => {
    expect(averageColor(split(), 0, 0, 5)).toEqual({ r: 100, g: 0, b: 50 })
  })

  it('returns null outside the photo', () => {
    expect(averageColor(split(), -1, 2, 1)).toBeNull()
    expect(averageColor(split(), 2, 4, 1)).toBeNull()
  })
})
