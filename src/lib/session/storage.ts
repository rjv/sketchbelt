import { createStore, delMany, get, getMany, keys, set, setMany, type UseStore } from 'idb-keyval'
import { parseSession, serializeSession, type SessionState } from './format'

/*
 * Sessions are stored under their own ids, with a pointer to the current one:
 *
 *   current        -> id
 *   session:<id>   -> SessionRecord (small, rewritten on every change)
 *   photo:<id>     -> PhotoRecord (large, written once)
 *
 * Only the current session is kept for now. A gallery would stop deleting the others.
 */
const CURRENT = 'current'
const sessionKey = (id: string) => `session:${id}`
const photoKey = (id: string) => `photo:${id}`

/** An encoded image. Stored as bytes because Safari has been unreliable at storing Blobs. */
interface PhotoRecord {
  type: string
  bytes: ArrayBuffer
}

export interface StoredSession {
  id: string
  photo: Blob
  state: SessionState
}

let store: UseStore | null = null

/** Run against the store. Safari can drop the connection in the background, so retry once on a new one. */
async function withStore<T>(run: (store: UseStore) => Promise<T>): Promise<T> {
  try {
    return await run((store ??= createStore('sketchbelt', 'sessions')))
  } catch {
    store = createStore('sketchbelt', 'sessions')
    return run(store)
  }
}

/** Store a new session with its photo and make it the current one, replacing any other. */
export async function saveNewSession(id: string, photo: Blob, state: SessionState): Promise<void> {
  const record: PhotoRecord = { type: photo.type, bytes: await photo.arrayBuffer() }
  // All in one transaction, so a photo is never paired with another photo's shapes.
  await withStore((s) =>
    setMany(
      [
        [photoKey(id), record],
        [sessionKey(id), serializeSession(state, Date.now())],
        [CURRENT, id],
      ],
      s,
    ),
  )
  const keep: IDBValidKey[] = [CURRENT, sessionKey(id), photoKey(id)]
  try {
    await withStore(async (s) => delMany((await keys(s)).filter((k) => !keep.includes(k)), s))
  } catch {
    // The new session is safe; leftovers get cleared next time.
  }
}

/** Update the drawing of a session whose photo is already stored. */
export function saveSessionState(id: string, state: SessionState): Promise<void> {
  return withStore((s) => set(sessionKey(id), serializeSession(state, Date.now()), s))
}

/** The current session, or null if there isn't one. Throws if it can't be read. */
export async function loadCurrentSession(): Promise<StoredSession | null> {
  const id = await withStore((s) => get<string>(CURRENT, s))
  if (id === undefined) return null
  const [photo, session] = await withStore((s) => getMany([photoKey(id), sessionKey(id)], s))
  const { type, bytes } = (photo ?? {}) as Partial<PhotoRecord>
  if (typeof type !== 'string' || !(bytes instanceof ArrayBuffer)) {
    throw new Error('Saved session is unreadable: bad photo')
  }
  return { id, photo: new Blob([bytes], { type }), state: parseSession(session) }
}
