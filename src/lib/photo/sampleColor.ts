import type { Rgb } from '../color'

export interface Pixels {
  data: ArrayLike<number>
  width: number
  height: number
}

/**
 * Average RGB of the square of pixels within `radius` of (x, y), in photo pixels.
 * Returns null when (x, y) is outside the photo.
 */
export function averageColor(px: Pixels, x: number, y: number, radius: number): Rgb | null {
  const cx = Math.floor(x)
  const cy = Math.floor(y)
  if (cx < 0 || cy < 0 || cx >= px.width || cy >= px.height) return null

  const r0 = Math.max(0, Math.round(radius))
  let r = 0
  let g = 0
  let b = 0
  let n = 0
  for (let py = Math.max(0, cy - r0); py <= Math.min(px.height - 1, cy + r0); py++) {
    for (let pxx = Math.max(0, cx - r0); pxx <= Math.min(px.width - 1, cx + r0); pxx++) {
      const i = (py * px.width + pxx) * 4
      r += px.data[i]
      g += px.data[i + 1]
      b += px.data[i + 2]
      n++
    }
  }
  return { r: r / n, g: g / n, b: b / n }
}
