import { describe, expect, it } from 'vitest'
import {
  addLayer,
  addShape,
  emptyDoc,
  findShape,
  insertCorner,
  moveCorner,
  moveLayer,
  moveShape,
  moveShapeToLayer,
  nextLayerName,
  removeCorner,
  removeLayer,
  removeShape,
  shapeAt,
  updateLayer,
  type Doc,
} from './model'
import { signedArea } from '../geometry/polygon'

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

describe('shape operations', () => {
  const square = (id: string, x: number, y: number, size = 10) => ({
    id,
    points: [{ x, y }, { x: x + size, y }, { x: x + size, y: y + size }, { x, y: y + size }],
  })
  const photo = { width: 100, height: 100 }

  /** Layer a: a1, a2 (overlapping); layer b: b1 over both; layer c: empty. */
  function drawing(): Doc {
    let doc = addShape(threeLayers(), 'a', square('a1', 0, 0))
    doc = addShape(doc, 'a', square('a2', 5, 0))
    return addShape(doc, 'b', square('b1', 8, 0))
  }
  const hit = (doc: Doc, x: number, y: number, tolerance = 0) => shapeAt(doc, { x, y }, tolerance)?.shape.id

  it('finds the topmost layer, then the last-drawn shape', () => {
    expect(hit(drawing(), 9, 5)).toBe('b1')
    expect(hit(drawing(), 6, 5)).toBe('a2')
    expect(hit(drawing(), 2, 5)).toBe('a1')
    expect(hit(drawing(), 50, 50)).toBeUndefined()
  })

  it('skips hidden layers', () => {
    expect(hit(updateLayer(drawing(), 'b', { visible: false }), 9, 5)).toBe('a2')
  })

  it('uses the tolerance only when no shape contains the point', () => {
    expect(hit(drawing(), 20, 5, 3)).toBe('b1')
    expect(hit(drawing(), 7, 5, 3)).toBe('a2')
    expect(hit(drawing(), 22, 5, 3)).toBeUndefined()
  })

  it('moves one shape and leaves the original doc alone', () => {
    const doc = drawing()
    const moved = moveShape(doc, 'a1', 3, 4, photo)
    expect(findShape(moved, 'a1')?.shape).toEqual(square('a1', 3, 4))
    expect(findShape(moved, 'a2')?.shape).toBe(findShape(doc, 'a2')?.shape)
    expect(findShape(doc, 'a1')?.shape).toEqual(square('a1', 0, 0))
  })

  it('stops a moved shape at the photo edges', () => {
    expect(findShape(moveShape(drawing(), 'a2', -50, 500, photo), 'a2')?.shape).toEqual(square('a2', 0, 90))
  })

  it('returns the same doc when a move changes nothing', () => {
    const doc = drawing()
    expect(moveShape(doc, 'a1', -5, 0, photo)).toBe(doc)
    expect(moveShape(doc, 'missing', 5, 5, photo)).toBe(doc)
  })

  it('removes a shape', () => {
    const doc = removeShape(drawing(), 'a1')
    expect(doc.layers[0].shapes.map((s) => s.id)).toEqual(['a2'])
    expect(removeShape(doc, 'a1')).toBe(doc)
  })

  it('moves a shape to the top of another layer', () => {
    const doc = moveShapeToLayer(drawing(), 'a1', 'b')
    expect(doc.layers.map((l) => l.shapes.map((s) => s.id))).toEqual([['a2'], ['b1', 'a1'], []])
  })

  it('ignores a move to the same or a missing layer', () => {
    const doc = drawing()
    expect(moveShapeToLayer(doc, 'a1', 'a')).toBe(doc)
    expect(moveShapeToLayer(doc, 'a1', 'missing')).toBe(doc)
  })
})

describe('corner operations', () => {
  const pts = (...xy: [number, number][]) => xy.map(([x, y]) => ({ x, y }))
  const square = pts([0, 0], [10, 0], [10, 10], [0, 10])
  const triangle = pts([0, 0], [10, 0], [0, 10])
  const withShape = (points: { x: number; y: number }[]) => addShape(threeLayers(), 'b', { id: 's', points })
  const corners = (doc: Doc) => findShape(doc, 's')!.shape.points

  it('moves a corner and leaves the original doc alone', () => {
    const doc = withShape(square)
    expect(corners(moveCorner(doc, 's', 2, { x: 20, y: 15 }))).toEqual(pts([0, 0], [10, 0], [20, 15], [0, 10]))
    expect(corners(doc)).toEqual(square)
  })

  it('keeps the winding clockwise when a corner crosses the opposite edge', () => {
    const moved = corners(moveCorner(withShape(triangle), 's', 0, { x: 20, y: 20 }))
    expect(moved).toHaveLength(3)
    expect(moved).toContainEqual({ x: 20, y: 20 })
    expect(signedArea(moved)).toBeGreaterThan(0)
  })

  it('merges a corner dropped on its neighbour', () => {
    expect(corners(moveCorner(withShape(square), 's', 1, { x: 10, y: 10 }))).toEqual(pts([0, 0], [10, 10], [0, 10]))
  })

  it('refuses a move that leaves no area', () => {
    const doc = withShape(triangle)
    expect(moveCorner(doc, 's', 0, { x: 5, y: 5 })).toBe(doc)
    expect(moveCorner(doc, 's', 0, { x: 10, y: 0 })).toBe(doc)
  })

  it('inserts a corner after the given one, including on the closing edge', () => {
    const doc = withShape(square)
    expect(corners(insertCorner(doc, 's', 0, { x: 5, y: 0 }))).toEqual(pts([0, 0], [5, 0], [10, 0], [10, 10], [0, 10]))
    expect(corners(insertCorner(doc, 's', 3, { x: -5, y: 5 }))).toEqual([...square, { x: -5, y: 5 }])
  })

  it('removes a corner', () => {
    expect(corners(removeCorner(withShape(square), 's', 1))).toEqual(pts([0, 0], [10, 10], [0, 10]))
  })

  it('refuses to remove a corner from a triangle, or one that leaves no area', () => {
    const doc = withShape(triangle)
    expect(removeCorner(doc, 's', 1)).toBe(doc)
    const flat = withShape(pts([0, 0], [5, 0], [10, 0], [5, 10]))
    expect(removeCorner(flat, 's', 3)).toBe(flat)
  })

  it('returns the same doc when nothing changes', () => {
    const doc = withShape(square)
    expect(moveCorner(doc, 's', 0, { x: 0, y: 0 })).toBe(doc)
    expect(moveCorner(doc, 's', 9, { x: 5, y: 5 })).toBe(doc)
    expect(insertCorner(doc, 'missing', 0, { x: 5, y: 5 })).toBe(doc)
  })
})
