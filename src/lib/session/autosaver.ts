export interface Autosaver {
  /** Note a change; it's saved once changes pause for a moment. */
  schedule(): void
  /** Save any unsaved changes now. */
  flush(): Promise<void>
}

/**
 * Debounces saves and never runs two at once. The delay is short because browsers
 * don't reliably finish a save that starts while the page is unloading. After a failed save the changes
 * stay marked as unsaved, so the next change or flush tries again.
 */
export function createAutosaver(
  save: () => Promise<void>,
  onError: (error: unknown) => void,
  delay = 100,
): Autosaver {
  let timer: ReturnType<typeof setTimeout> | undefined
  let dirty = false
  let running: Promise<void> | null = null

  async function run() {
    // Loop to pick up changes made while a save was in progress.
    while (dirty) {
      dirty = false
      try {
        await save()
      } catch (error) {
        dirty = true
        onError(error)
        return
      }
    }
  }

  function flush(): Promise<void> {
    clearTimeout(timer)
    running ??= run().finally(() => (running = null))
    return running
  }

  return {
    schedule() {
      dirty = true
      clearTimeout(timer)
      timer = setTimeout(flush, delay)
    },
    flush,
  }
}
