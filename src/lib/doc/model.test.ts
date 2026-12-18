import { describe, expect, it } from 'vitest'
import {
  addLayer,
  addShape,
  emptyDoc,
  moveLayer,
  nextLayerName,
  removeLayer,
  updateLayer,
  type Doc,
} from './model'

function threeLayers(): Doc {
  let doc = emptyDoc()
  for (const id of ['a', 'b', 'c']) doc = addLayer(doc, { id, name: `Layer ${id}`, color: '#000000' })
  return doc
}

const ids = (doc: Doc) => doc.layers.map((l) => l.id)

describe('addLayer', () => {
  it('adds new layers on top with defaults', () => {
    const doc = threeLayers()
    expect(ids(doc)).toEqual(['a', 'b', 'c'])
    expect(doc.layers[0]).toMatchObject({ visible: true, shapes: [] })
  })
})

describe('nextLayerName', () => {
  it('counts up from existing "Layer n" names', () => {
    let doc = addLayer(emptyDoc(), { id: 'x', name: 'Layer 4', color: '#000000' })
    expect(nextLayerName(doc)).toBe('Layer 5')
    doc = addLayer(emptyDoc(), { id: 'x', name: 'Sky', color: '#000000' })
    expect(nextLayerName(doc)).toBe('Layer 2')
    expect(nextLayerName(emptyDoc())).toBe('Layer 1')
  })
})

describe('updateLayer', () => {
  it('changes only the named layer', () => {
    const doc = updateLayer(threeLayers(), 'b', { name: 'Sky', opacity: 0.5 })
    expect(doc.layers[1]).toMatchObject({ name: 'Sky', opacity: 0.5 })
    expect(doc.layers[0].name).toBe('Layer a')
  })

  it('returns the same doc when nothing changes', () => {
    const doc = threeLayers()
    expect(updateLayer(doc, 'b', { name: 'Layer b' })).toBe(doc)
    expect(updateLayer(doc, 'missing', { name: 'x' })).toBe(doc)
  })
})

describe('removeLayer', () => {
  it('removes the layer', () => {
    expect(ids(removeLayer(threeLayers(), 'b'))).toEqual(['a', 'c'])
  })
})

describe('moveLayer', () => {
  it('moves up and down', () => {
    expect(ids(moveLayer(threeLayers(), 'a', 1))).toEqual(['b', 'a', 'c'])
    expect(ids(moveLayer(threeLayers(), 'c', -1))).toEqual(['a', 'c', 'b'])
  })

  it('does nothing at the ends', () => {
    const doc = threeLayers()
    expect(moveLayer(doc, 'c', 1)).toBe(doc)
    expect(moveLayer(doc, 'a', -1)).toBe(doc)
  })
})

describe('addShape', () => {
  it('adds a shape to the named layer only', () => {
    const shape = { id: 's', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }] }
    const doc = addShape(threeLayers(), 'b', shape)
    expect(doc.layers[1].shapes).toEqual([shape])
    expect(doc.layers[0].shapes).toEqual([])
  })
})
