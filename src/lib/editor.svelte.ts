import { rgbToHex } from './color'
import {
  addLayer,
  addShape,
  emptyDoc,
  findLayer,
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
  starterColor,
  updateLayer,
  type Doc,
  type LayerPatch,
} from './doc/model'
import { commit, createHistory, endMerge, redo, undo, type History } from './doc/history'
import { cleanPolygon, distance, isValidPolygon } from './geometry/polygon'
import { newId } from './ids'
import { averageColor } from './photo/sampleColor'
import type { SessionState, Tool } from './session/format'
import type { Point } from './view/viewport'

/** All editing state, shared by the canvas and the panels. */
class Editor {
  photo = $state.raw<HTMLCanvasElement | null>(null)
  /** Pixels of the photo, for the eyedropper (and later the magic wand). */
  private pixels: ImageData | null = null

  history = $state.raw<History<Doc>>(createHistory(emptyDoc()))
  activeLayerId = $state<string | null>(null)
  /** The selected shape. It's always on the active layer, and that layer is visible. */
  selectedShapeId = $state<string | null>(null)
  /**
   * The selected corner of the selected shape. Held as the point itself, so it
   * lapses by itself when that corner changes or another shape is selected.
   */
  private cornerPoint = $state.raw<Point | null>(null)
  tool = $state<Tool>('polygon')
  /** Corners of the polygon being drawn, in photo pixels. Not part of undo history. */
  draft = $state.raw<Point[]>([])
  /** The layer waiting for its colour to be picked from the photo, if any. */
  pickingLayerId = $state<string | null>(null)
  outlines = $state(true)
  /** A short message for the user, e.g. why a tap did nothing. */
  message = $state<string | null>(null)

  doc = $derived(this.history.present)
  activeLayer = $derived(findLayer(this.history.present, this.activeLayerId) ?? null)
  pickingLayer = $derived(findLayer(this.history.present, this.pickingLayerId) ?? null)
  selectedShape = $derived(findShape(this.history.present, this.selectedShapeId)?.shape ?? null)
  /** Index of the selected corner within the selected shape, or null. */
  selectedCorner = $derived.by(() => {
    const index = this.cornerPoint ? (this.selectedShape?.points.indexOf(this.cornerPoint) ?? -1) : -1
    return index < 0 ? null : index
  })
  canUndo = $derived(this.draft.length > 0 || this.history.past.length > 0)
  canRedo = $derived(this.draft.length === 0 && this.history.future.length > 0)

  // --- Photo ---------------------------------------------------------------

  /** Load a new photo and start over with an empty document. */
  setPhoto(photo: HTMLCanvasElement) {
    this.photo = photo
    const ctx = photo.getContext('2d', { willReadFrequently: true })
    this.pixels = ctx ? ctx.getImageData(0, 0, photo.width, photo.height) : null
    this.history = createHistory(emptyDoc())
    this.activeLayerId = null
    this.selectedShapeId = null
    this.draft = []
    this.pickingLayerId = null
  }

  /** Load a saved session: its photo, drawing and settings, with a fresh undo history. */
  restore(photo: HTMLCanvasElement, state: SessionState) {
    this.setPhoto(photo)
    this.history = createHistory(state.doc)
    this.activeLayerId = state.activeLayerId
    this.tool = state.tool
    this.outlines = state.outlines
    this.afterDocChange()
    this.draft = this.activeLayer ? state.draft : []
  }

  /** What to save of the current session, besides the photo. */
  sessionState(): SessionState {
    return {
      doc: this.doc,
      activeLayerId: this.activeLayerId,
      tool: this.tool,
      draft: this.draft,
      outlines: this.outlines,
    }
  }

  hasShapes(): boolean {
    return this.doc.layers.some((l) => l.shapes.length > 0)
  }

  /** Average colour around a photo point, as #rrggbb; null outside the photo. */
  sampleColor(at: Point, radius: number): string | null {
    if (!this.pixels) return null
    const rgb = averageColor(this.pixels, at.x, at.y, radius)
    return rgb ? rgbToHex(rgb) : null
  }

  // --- History -------------------------------------------------------------

  private change(next: Doc, mergeKey: string | null = null) {
    this.history = commit(this.history, next, mergeKey)
    this.afterDocChange()
  }

  /** Keep the selection and the active and picking layers pointing at things that exist. */
  private afterDocChange() {
    const layers = this.history.present.layers
    const selected = findShape(this.history.present, this.selectedShapeId)
    if (selected?.layer.visible) this.activeLayerId = selected.layer.id
    else this.selectedShapeId = null
    if (!layers.some((l) => l.id === this.activeLayerId)) {
      this.activeLayerId = layers.length ? layers[layers.length - 1].id : null
    }
    if (this.pickingLayerId && !layers.some((l) => l.id === this.pickingLayerId)) {
      this.pickingLayerId = null
    }
  }

  /** End a run of merged changes, e.g. when a slider is released. */
  endChange() {
    this.history = endMerge(this.history)
  }

  /** While drawing a polygon, undo removes its last corner; otherwise it undoes the last change. */
  undo() {
    if (this.draft.length > 0) {
      this.draft = this.draft.slice(0, -1)
      return
    }
    this.history = undo(this.history)
    this.afterDocChange()
  }

  redo() {
    if (this.draft.length > 0) return
    this.history = redo(this.history)
    this.afterDocChange()
  }

  // --- Layers --------------------------------------------------------------

  /** Add a layer on top, make it active, and ask for its colour to be picked from the photo. */
  addLayer() {
    const id = newId()
    const doc = this.doc
    this.change(addLayer(doc, { id, name: nextLayerName(doc), color: starterColor(doc.layers.length) }))
    this.selectLayer(id)
    if (this.photo) this.pickingLayerId = id
  }

  selectLayer(id: string) {
    if (id !== this.activeLayerId) this.selectedShapeId = null
    this.activeLayerId = id
  }

  updateLayer(id: string, patch: LayerPatch, mergeKey: string | null = null) {
    this.change(updateLayer(this.doc, id, patch), mergeKey)
  }

  moveLayer(id: string, delta: 1 | -1) {
    this.change(moveLayer(this.doc, id, delta))
  }

  deleteLayer(id: string) {
    this.change(removeLayer(this.doc, id))
  }

  startPicking(id: string) {
    this.selectLayer(id)
    this.pickingLayerId = id
    this.draft = []
  }

  cancelPicking() {
    this.pickingLayerId = null
  }

  /** Finish picking: set the waiting layer's colour. */
  pickColor(color: string) {
    const id = this.pickingLayerId
    if (!id) return
    this.pickingLayerId = null
    this.updateLayer(id, { color })
  }

  // --- Selected shape ------------------------------------------------------

  /** Select a shape and switch to its layer; null deselects. */
  selectShape(id: string | null) {
    const found = findShape(this.doc, id)
    this.selectedShapeId = found ? found.shape.id : null
    this.cornerPoint = null
    if (found) this.activeLayerId = found.layer.id
  }

  moveSelected(dx: number, dy: number) {
    if (!this.selectedShapeId || !this.photo) return
    this.change(moveShape(this.doc, this.selectedShapeId, dx, dy, this.photo))
  }

  deleteSelected() {
    if (this.selectedShapeId) this.change(removeShape(this.doc, this.selectedShapeId))
  }

  /** Move the selected shape to another layer, showing that layer if it's hidden. */
  moveSelectedToLayer(layerId: string) {
    if (!this.selectedShapeId) return
    this.change(updateLayer(moveShapeToLayer(this.doc, this.selectedShapeId, layerId), layerId, { visible: true }))
  }

  // --- Corners of the selected shape ---------------------------------------

  /** Select a corner of the selected shape; null deselects. */
  selectCorner(index: number | null) {
    this.cornerPoint = index === null ? null : (this.selectedShape?.points[index] ?? null)
  }

  /** Move a corner and select it. */
  moveCorner(index: number, to: Point) {
    if (this.selectedShapeId) this.placeCorner(moveCorner(this.doc, this.selectedShapeId, index, to), to)
  }

  /** Add a corner on the edge after corner `index`, and select it. */
  insertCorner(index: number, at: Point) {
    if (this.selectedShapeId) this.placeCorner(insertCorner(this.doc, this.selectedShapeId, index, at), at)
  }

  private placeCorner(next: Doc, at: Point) {
    if (next === this.doc) {
      this.message = "The corner can't go there: the shape would have no area."
      return
    }
    this.change(next)
    // Tidying the shape can renumber its corners, so find the placed one by position.
    const points = this.selectedShape?.points ?? []
    this.cornerPoint = points.reduce<Point | null>(
      (best, p) => (best && distance(best, at) <= distance(p, at) ? best : p),
      null,
    )
  }

  removeSelectedCorner() {
    const shape = this.selectedShape
    if (!shape || this.selectedCorner === null) return
    const next = removeCorner(this.doc, shape.id, this.selectedCorner)
    if (next === this.doc) {
      this.message =
        shape.points.length <= 3
          ? 'A shape needs at least 3 corners.'
          : "That corner can't be removed: the shape would have no area."
      return
    }
    this.change(next)
  }

  // --- Polygon tool --------------------------------------------------------

  addDraftPoint(p: Point) {
    if (!this.activeLayer) {
      this.message = 'Add a layer first.'
      return
    }
    this.draft = [...this.draft, p]
  }

  /** Add a cleaned, valid polygon to the active layer in a single undo step. */
  addPolygon(rawPoints: readonly Point[]): boolean {
    const layer = this.activeLayer
    const points = cleanPolygon(rawPoints)
    if (!layer || !isValidPolygon(points)) return false
    let doc = addShape(this.doc, layer.id, { id: newId(), points })
    // A new shape on a hidden layer would vanish, so show the layer.
    if (!layer.visible) doc = updateLayer(doc, layer.id, { visible: true })
    this.change(doc)
    return true
  }

  /** Close the polygon being drawn and add it to the active layer. Returns whether it was added. */
  closeDraft(): boolean {
    if (!this.addPolygon(this.draft)) {
      if (this.draft.length >= 3) this.message = 'That shape has no area. Spread the corners out.'
      return false
    }
    this.draft = []
    return true
  }

  cancelDraft() {
    this.draft = []
  }

  setTool(tool: Tool) {
    this.tool = tool
    this.draft = []
    // Keep the selection while moving the view, but not while drawing.
    if (tool === 'polygon' || tool === 'freehand') this.selectedShapeId = null
  }
}

export const editor = new Editor()
