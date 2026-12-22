import { describe, expect, it } from 'vitest'
import { parseSession, serializeSession, type SessionState } from './format'

const state: SessionState = {
  doc: {
    layers: [
      { id: 'a', name: 'Sky', color: '#8899aa', opacity: 0.85, visible: true, shapes: [] },
      {
        id: 'b',
        name: 'Hill',
        color: '#5f7f6e',
        opacity: 0.4,
        visible: false,
        shapes: [{ id: 's', points: [{ x: 0, y: 0 }, { x: 10.25, y: 0 }, { x: 10, y: 9.5 }] }],
      },
    ],
  },
  activeLayerId: 'b',
  tool: 'hand',
  draft: [{ x: 1.5, y: 2 }],
  outlines: false,
}

const record = () => structuredClone(serializeSession(state, 123)) as any

describe('session format', () => {
  it('round-trips exactly', () => {
    expect(parseSession(record())).toEqual(state)
    const freehand = { ...state, tool: 'freehand' as const }
    expect(parseSession(structuredClone(serializeSession(freehand, 456)))).toEqual(freehand)
  })

  it('falls back to defaults for bad settings', () => {
    const parsed = parseSession({ ...record(), tool: 'laser', outlines: 'yes', activeLayerId: 7 })
    expect(parsed).toEqual({ ...state, tool: 'polygon', outlines: true, activeLayerId: null })
  })

  it.each([
    ['nothing', () => undefined],
    ['an unknown version', () => ({ ...record(), version: 99 })],
    ['missing layers', () => ({ ...record(), doc: {} })],
    ['a bad colour', () => { const r = record(); r.doc.layers[0].color = 'red'; return r }],
    ['a non-finite corner', () => { const r = record(); r.doc.layers[1].shapes[0].points[0].x = NaN; return r }],
  ])('rejects %s', (_, make) => {
    expect(() => parseSession(make())).toThrow(/unreadable/)
  })
})
