/** Immutable undo/redo history of snapshots. */
export interface History<T> {
  past: T[]
  present: T
  future: T[]
  /** Key of the last commit; a following commit with the same key merges into it. */
  lastKey: string | null
}

export const HISTORY_LIMIT = 200

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], lastKey: null }
}

/**
 * Record a new present. Commits that share `key` back to back (e.g. one slider drag)
 * merge into a single undo step. Committing the current value changes nothing.
 */
export function commit<T>(h: History<T>, next: T, key: string | null = null): History<T> {
  if (next === h.present) return h
  if (key !== null && key === h.lastKey) {
    return { past: h.past, present: next, future: [], lastKey: key }
  }
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [], lastKey: key }
}

/** Stop merging: the next commit starts a new undo step even if its key matches. */
export function endMerge<T>(h: History<T>): History<T> {
  return h.lastKey === null ? h : { ...h, lastKey: null }
}

export function undo<T>(h: History<T>): History<T> {
  if (h.past.length === 0) return h
  return {
    past: h.past.slice(0, -1),
    present: h.past[h.past.length - 1],
    future: [h.present, ...h.future],
    lastKey: null,
  }
}

export function redo<T>(h: History<T>): History<T> {
  if (h.future.length === 0) return h
  return {
    past: [...h.past, h.present],
    present: h.future[0],
    future: h.future.slice(1),
    lastKey: null,
  }
}
