import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAutosaver } from './autosaver'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('createAutosaver', () => {
  it('saves once after changes pause', async () => {
    const save = vi.fn(async () => {})
    const saver = createAutosaver(save, () => {}, 100)
    saver.schedule()
    await vi.advanceTimersByTimeAsync(60)
    saver.schedule()
    await vi.advanceTimersByTimeAsync(60)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(60)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('flushes immediately, and only when something changed', async () => {
    const save = vi.fn(async () => {})
    const saver = createAutosaver(save, () => {}, 100)
    await saver.flush()
    expect(save).not.toHaveBeenCalled()
    saver.schedule()
    await saver.flush()
    await vi.advanceTimersByTimeAsync(200)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('saves again, without overlapping, when changed during a save', async () => {
    const finish: (() => void)[] = []
    const save = vi.fn(() => new Promise<void>((resolve) => finish.push(resolve)))
    const saver = createAutosaver(save, () => {}, 100)
    saver.schedule()
    const done = saver.flush()
    saver.schedule()
    void saver.flush()
    expect(save).toHaveBeenCalledTimes(1)
    finish[0]()
    await vi.advanceTimersByTimeAsync(0)
    expect(save).toHaveBeenCalledTimes(2)
    finish[1]()
    await done
  })

  it('reports a failure and retries on the next flush', async () => {
    const save = vi.fn(async () => {}).mockRejectedValueOnce(new Error('full'))
    const onError = vi.fn()
    const saver = createAutosaver(save, onError, 100)
    saver.schedule()
    await saver.flush()
    expect(onError).toHaveBeenCalledTimes(1)
    await saver.flush()
    expect(save).toHaveBeenCalledTimes(2)
  })
})
