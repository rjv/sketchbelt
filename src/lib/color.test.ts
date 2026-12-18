import { describe, expect, it } from 'vitest'
import { hexToRgb, inkFor, luminance, rgbToHex } from './color'

describe('hex conversion', () => {
  it('round-trips', () => {
    expect(rgbToHex(hexToRgb('#5f8a6e'))).toBe('#5f8a6e')
  })

  it('reads short hex', () => {
    expect(hexToRgb('#fa0')).toEqual({ r: 255, g: 170, b: 0 })
  })

  it('rounds and clamps channels', () => {
    expect(rgbToHex({ r: 254.6, g: -3, b: 300 })).toBe('#ff00ff')
  })
})

describe('luminance and inkFor', () => {
  it('ranks black below white', () => {
    expect(luminance({ r: 0, g: 0, b: 0 })).toBe(0)
    expect(luminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(1)
  })

  it('uses dark ink on light fills and light ink on dark fills', () => {
    expect(inkFor('#f1ede4')).toContain('0, 0, 0')
    expect(inkFor('#1e1f22')).toContain('255, 255, 255')
  })
})
