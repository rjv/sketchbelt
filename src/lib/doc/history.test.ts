import { describe, expect, it } from 'vitest'
import { commit, createHistory, endMerge, HISTORY_LIMIT, redo, undo } from './history'

describe('history', () => {
  it('undoes and redoes commits in order', () => {
    let h = createHistory(0)
    h = commit(h, 1)
    h = commit(h, 2)
    h = undo(h)
    expect(h.present).toBe(1)
    h = undo(h)
    expect(h.present).toBe(0)
    h = redo(h)
    expect(h.present).toBe(1)
  })

  it('does nothing past either end', () => {
    const h = createHistory('a')
    expect(undo(h)).toBe(h)
    expect(redo(h)).toBe(h)
  })

  it('a new commit clears the redo stack', () => {
    let h = commit(commit(createHistory(0), 1), 2)
    h = commit(undo(h), 5)
    expect(h.future).toEqual([])
    expect(h.past).toEqual([0, 1])
  })

  it('ignores a commit of the current value', () => {
    const h = commit(createHistory(0), 1)
    expect(commit(h, h.present)).toBe(h)
  })

  it('merges consecutive commits with the same key into one step', () => {
    let h = createHistory(0)
    h = commit(h, 10, 'opacity')
    h = commit(h, 20, 'opacity')
    h = commit(h, 30, 'opacity')
    expect(h.present).toBe(30)
    expect(undo(h).present).toBe(0)
  })

  it('starts a new step after endMerge or a different key', () => {
    let h = commit(createHistory(0), 10, 'a')
    h = commit(endMerge(h), 20, 'a')
    h = commit(h, 30, 'b')
    expect(undo(h).present).toBe(20)
    expect(undo(undo(h)).present).toBe(10)
  })

  it('does not merge across an undo', () => {
    let h = commit(commit(createHistory(0), 1, 'k'), 2)
    h = commit(undo(h), 3, 'k')
    expect(undo(h).present).toBe(1)
  })

  it('caps the number of undo steps', () => {
    let h = createHistory(0)
    for (let i = 1; i <= HISTORY_LIMIT + 10; i++) h = commit(h, i)
    expect(h.past.length).toBe(HISTORY_LIMIT)
  })
})
