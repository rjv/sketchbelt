import 'fake-indexeddb/auto'
import { clear, createStore, del, keys, set } from 'idb-keyval'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SessionState } from './format'
import { loadCurrentSession, saveNewSession, saveSessionState } from './storage'

const raw = createStore('sketchbelt', 'sessions')
const photo = (text: string) => new Blob([text], { type: 'image/png' })
const state = (name: string): SessionState => ({
  doc: { layers: [{ id: 'l', name, color: '#112233', opacity: 1, visible: true, shapes: [] }] },
  activeLayerId: 'l',
  tool: 'polygon',
  draft: [],
  outlines: true,
})

beforeEach(() => clear(raw))

describe('session storage', () => {
  it('has no session at first', async () => {
    expect(await loadCurrentSession()).toBeNull()
  })

  it('restores the photo and the latest state', async () => {
    await saveNewSession('1', photo('cat'), state('before'))
    await saveSessionState('1', state('after'))
    const saved = await loadCurrentSession()
    expect(saved?.id).toBe('1')
    expect(saved?.state).toEqual(state('after'))
    expect(saved?.photo.type).toBe('image/png')
    expect(await saved?.photo.text()).toBe('cat')
  })

  it('replaces the old session when a new photo is saved', async () => {
    await saveNewSession('1', photo('cat'), state('old'))
    await saveNewSession('2', photo('dog'), state('new'))
    const saved = await loadCurrentSession()
    expect(await saved?.photo.text()).toBe('dog')
    expect(saved?.state).toEqual(state('new'))
    expect((await keys(raw)).sort()).toEqual(['current', 'photo:2', 'session:2'])
  })

  it('throws when the photo or drawing is missing or damaged', async () => {
    await saveNewSession('1', photo('cat'), state('a'))
    await set('session:1', { junk: true }, raw)
    await expect(loadCurrentSession()).rejects.toThrow(/unreadable/)
    await saveSessionState('1', state('a'))
    await del('photo:1', raw)
    await expect(loadCurrentSession()).rejects.toThrow(/unreadable/)
  })
})
