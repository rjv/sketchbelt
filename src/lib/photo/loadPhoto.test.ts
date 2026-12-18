import { describe, expect, it } from 'vitest'
import { fitWithin, MAX_PHOTO_SIDE } from './loadPhoto'

describe('fitWithin', () => {
  it('scales a large landscape photo so its width is the max', () => {
    expect(fitWithin({ width: 4032, height: 3024 }, MAX_PHOTO_SIDE)).toEqual({ width: 2048, height: 1536 })
  })

  it('scales a large portrait photo so its height is the max', () => {
    expect(fitWithin({ width: 3024, height: 4032 }, 2048)).toEqual({ width: 1536, height: 2048 })
  })

  it('never scales a small photo up', () => {
    expect(fitWithin({ width: 800, height: 600 }, 2048)).toEqual({ width: 800, height: 600 })
  })

  it('never produces a zero-sized side', () => {
    expect(fitWithin({ width: 10000, height: 1 }, 2048)).toEqual({ width: 2048, height: 1 })
  })
})
