import { editor } from '../editor.svelte'
import { newId } from '../ids'
import { encodePhoto, loadPhoto } from '../photo/loadPhoto'
import { createAutosaver } from './autosaver'
import { loadCurrentSession, saveNewSession, saveSessionState } from './storage'

/** Give up on restoring after this long, so stuck storage can't block the app. */
const RESTORE_TIMEOUT = 5000

/** The photo that is already stored, and the session it's stored under. */
let stored: { id: string; photo: HTMLCanvasElement } | null = null
let warned = false

async function save() {
  const photo = editor.photo
  if (!photo) return
  const state = editor.sessionState()
  if (stored?.photo === photo) {
    await saveSessionState(stored.id, state)
  } else {
    const id = newId()
    await saveNewSession(id, await encodePhoto(photo), state)
    stored = { id, photo }
  }
  warned = false
}

export const autosaver = createAutosaver(save, (error) => {
  console.error('Autosave failed', error)
  // Say it once, not after every change.
  if (!warned) editor.message = "Couldn't save your work in this browser."
  warned = true
})

/** Bring back the saved session, if there is one. Throws if it can't be read. */
export async function restoreSession(): Promise<void> {
  const read = async () => {
    const saved = await loadCurrentSession()
    return saved && { ...saved, photo: await loadPhoto(saved.photo) }
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out reading the saved session')), RESTORE_TIMEOUT)
  })
  try {
    const saved = await Promise.race([read(), timeout])
    if (!saved) return
    stored = { id: saved.id, photo: saved.photo }
    editor.restore(saved.photo, saved.state)
  } finally {
    clearTimeout(timer)
  }
}
