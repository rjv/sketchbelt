import { cleanPolygon, containsPoint, distanceToOutline, isValidPolygon } from '../geometry/polygon'
import type { Point, Size } from '../view/viewport'

export interface Shape {
  id: string
  /** Corners in photo pixels, clockwise. */
  points: Point[]
}

/** A colour group: every shape on a layer shares its colour. */
export interface Layer {
  id: string
  name: string
  /** #rrggbb */
  color: string
  /** 0..1 */
  opacity: number
  visible: boolean
  shapes: Shape[]
}

/** The editable document. Layers are stored bottom to top: the last one is drawn on top. */
export interface Doc {
  layers: Layer[]
}

export type LayerPatch = Partial<Pick<Layer, 'name' | 'color' | 'opacity' | 'visible'>>

export const DEFAULT_OPACITY = 0.85

/** Muted starting colours for new layers, until one is picked from the photo. */
const STARTER_COLORS = ['#8a6f5a', '#5f7f6e', '#6b7a99', '#a1864f', '#8c5f73', '#5d8a8a']

export function emptyDoc(): Doc {
  return { layers: [] }
}

export function starterColor(index: number): string {
  return STARTER_COLORS[index % STARTER_COLORS.length]
}

/** "Layer n", one higher than any existing "Layer n" name. */
export function nextLayerName(doc: Doc): string {
  let max = 0
  for (const layer of doc.layers) {
    const m = /^Layer (\d+)$/.exec(layer.name)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `Layer ${Math.max(max, doc.layers.length) + 1}`
}

export function findLayer(doc: Doc, id: string | null): Layer | undefined {
  return id === null ? undefined : doc.layers.find((l) => l.id === id)
}

/** Add a layer on top of the others. */
export function addLayer(doc: Doc, layer: Pick<Layer, 'id' | 'name' | 'color'>): Doc {
  const full: Layer = { ...layer, opacity: DEFAULT_OPACITY, visible: true, shapes: [] }
  return { ...doc, layers: [...doc.layers, full] }
}

function mapLayer(doc: Doc, id: string, fn: (layer: Layer) => Layer): Doc {
  let changed = false
  const layers = doc.layers.map((l) => {
    if (l.id !== id) return l
    const next = fn(l)
    if (next !== l) changed = true
    return next
  })
  return changed ? { ...doc, layers } : doc
}

/** Change a layer's settings. Returns the same doc when nothing actually changes. */
export function updateLayer(doc: Doc, id: string, patch: LayerPatch): Doc {
  return mapLayer(doc, id, (l) => {
    const same = (Object.keys(patch) as (keyof LayerPatch)[]).every((k) => l[k] === patch[k])
    return same ? l : { ...l, ...patch }
  })
}

export function removeLayer(doc: Doc, id: string): Doc {
  const layers = doc.layers.filter((l) => l.id !== id)
  return layers.length === doc.layers.length ? doc : { ...doc, layers }
}

/** Move a layer up (+1, towards the top) or down (-1). No-op at the ends. */
export function moveLayer(doc: Doc, id: string, delta: 1 | -1): Doc {
  const from = doc.layers.findIndex((l) => l.id === id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= doc.layers.length) return doc
  const layers = [...doc.layers]
  ;[layers[from], layers[to]] = [layers[to], layers[from]]
  return { ...doc, layers }
}

export function addShape(doc: Doc, layerId: string, shape: Shape): Doc {
  return mapLayer(doc, layerId, (l) => ({ ...l, shapes: [...l.shapes, shape] }))
}

export interface ShapeRef {
  layer: Layer
  shape: Shape
}

export function findShape(doc: Doc, id: string | null): ShapeRef | undefined {
  if (id === null) return undefined
  for (const layer of doc.layers) {
    const shape = layer.shapes.find((s) => s.id === id)
    if (shape) return { layer, shape }
  }
  return undefined
}

/**
 * The shape at a point: topmost visible layer first, last-drawn shape first.
 * If none contains the point, the first with an edge within `tolerance`, so thin
 * shapes can still be tapped.
 */
export function shapeAt(doc: Doc, p: Point, tolerance = 0): ShapeRef | undefined {
  const refs = doc.layers
    .filter((l) => l.visible)
    .flatMap((layer) => layer.shapes.map((shape) => ({ layer, shape })))
    .reverse()
  return (
    refs.find(({ shape }) => containsPoint(shape.points, p)) ??
    refs.find(({ shape }) => distanceToOutline(shape.points, p) <= tolerance)
  )
}

/** Replace a shape's corners. */
function setPoints(doc: Doc, { layer, shape }: ShapeRef, points: Point[]): Doc {
  return mapLayer(doc, layer.id, (l) => ({
    ...l,
    shapes: l.shapes.map((s) => (s.id === shape.id ? { ...s, points } : s)),
  }))
}

/** Move a shape by an offset, stopping at the edges of the photo. */
export function moveShape(doc: Doc, id: string, dx: number, dy: number, photo: Size): Doc {
  const found = findShape(doc, id)
  if (!found) return doc
  const { shape } = found
  const xs = shape.points.map((p) => p.x)
  const ys = shape.points.map((p) => p.y)
  const mx = clampOffset(dx, Math.min(...xs), Math.max(...xs), photo.width)
  const my = clampOffset(dy, Math.min(...ys), Math.max(...ys), photo.height)
  if (mx === 0 && my === 0) return doc
  const points = shape.points.map((p) => ({ x: p.x + mx, y: p.y + my }))
  return setPoints(doc, found, points)
}

/**
 * Change a shape's corners, tidying the result like a newly drawn shape. Corners that
 * land on a neighbour merge with it, and the order may reverse to stay clockwise, so
 * corner indexes can change. Returns the same doc if `index` doesn't exist, nothing
 * changes, or the shape would be left with fewer than 3 corners or no area.
 */
function editCorners(doc: Doc, id: string, index: number, edit: (points: Point[]) => void): Doc {
  const found = findShape(doc, id)
  if (!found?.shape.points[index]) return doc
  const before = found.shape.points
  const edited = [...before]
  edit(edited)
  const points = cleanPolygon(edited)
  if (!isValidPolygon(points)) return doc
  const same = points.length === before.length && points.every((p, i) => p.x === before[i].x && p.y === before[i].y)
  return same ? doc : setPoints(doc, found, points)
}

export function moveCorner(doc: Doc, id: string, index: number, to: Point): Doc {
  return editCorners(doc, id, index, (points) => points.splice(index, 1, to))
}

/** Add a corner on the edge that follows corner `index`. */
export function insertCorner(doc: Doc, id: string, index: number, at: Point): Doc {
  return editCorners(doc, id, index, (points) => points.splice(index + 1, 0, at))
}

export function removeCorner(doc: Doc, id: string, index: number): Doc {
  return editCorners(doc, id, index, (points) => points.splice(index, 1))
}

/** Limit an offset so the range min..max stays within 0..size. */
function clampOffset(offset: number, min: number, max: number, size: number): number {
  // `|| 0` turns -0 into 0.
  return Math.max(Math.min(0, -min), Math.min(Math.max(0, size - max), offset)) || 0
}

export function removeShape(doc: Doc, id: string): Doc {
  const found = findShape(doc, id)
  if (!found) return doc
  return mapLayer(doc, found.layer.id, (l) => ({ ...l, shapes: l.shapes.filter((s) => s.id !== id) }))
}

/** Move a shape to another layer, as that layer's newest shape. */
export function moveShapeToLayer(doc: Doc, id: string, layerId: string): Doc {
  const found = findShape(doc, id)
  if (!found || found.layer.id === layerId || !findLayer(doc, layerId)) return doc
  return addShape(removeShape(doc, id), layerId, found.shape)
}
