<script lang="ts">
  import { onMount } from 'svelte'
  import { inkFor } from '../lib/color'
  import { insertCorner, moveCorner, moveShape, shapeAt, type Doc, type Layer } from '../lib/doc/model'
  import { editor } from '../lib/editor.svelte'
  import { handleAt, shapeHandles, type Handle } from '../lib/geometry/handles'
  import { containsPoint, distance, distanceToOutline, isValidPolygon, signedArea } from '../lib/geometry/polygon'
  import { freehandTolerance, freehandToPolygon } from '../lib/geometry/simplify'
  import {
    fitView,
    keepInView,
    panBy,
    pinch,
    scaleLimits,
    screenToWorld,
    worldToScreen,
    zoomAt,
    type Point,
    type Size,
    type View,
  } from '../lib/view/viewport'

  let { photo }: { photo: HTMLCanvasElement } = $props()

  const ACCENT = '#5ec8ff'

  let container: HTMLDivElement
  let canvas: HTMLCanvasElement
  let ctx: CanvasRenderingContext2D | null = null

  let viewport: Size = { width: 0, height: 0 }
  let view: View = $state({ scale: 1, x: 0, y: 0 })
  /** True until the user zooms or pans; while true, resizing re-fits the photo. */
  let fitted = true

  const photoSize = $derived<Size>({ width: photo.width, height: photo.height })
  const zoomPercent = $derived(Math.round(view.scale * 100))

  // --- Gesture state -------------------------------------------------------

  /**
   * What the current pointer gesture is doing:
   * pan: one pointer moving the view; pinch: two pointers zooming and panning;
   * place: a polygon corner following the pointer until release;
   * draw: a freehand outline following the pointer until release;
   * pick: the eyedropper sampling under the pointer until release;
   * press: a press with the select tool that may become a tap or a drag;
   * drag: the selected shape following the pointer until release;
   * corner: a corner of the selected shape following the pointer until release;
   * idle: ignoring pointers until all are lifted (e.g. after a pinch).
   */
  type Mode = 'none' | 'pan' | 'pinch' | 'place' | 'draw' | 'pick' | 'press' | 'drag' | 'corner' | 'idle'
  let mode: Mode = $state('none')
  const pointers = new Map<number, Point>()
  let pointerType = 'mouse'

  /** Corner being placed, in photo pixels; follows the pointer until release. */
  let candidate: Point | null = null
  /** Points of the freehand outline being drawn, in photo pixels. */
  let stroke: Point[] = []
  /** Current tip of the freehand outline, in photo pixels (keeps the preview and loupe exact). */
  let strokeTip: Point | null = null
  /** Mouse position when hovering, in screen pixels. */
  let hover: Point | null = null
  /** Eyedropper preview: screen point and colour under it. */
  let pickPreview: { at: Point; color: string } | null = null
  let spaceHeld = $state(false)
  /** Where a select-tool press started, and what part of the selected shape (if any) it was on. */
  let press: { at: Point; onSelected: boolean; handle: Handle | null } | null = null
  /**
   * The corner being dragged (a new one, if dragging a midpoint) and where it is now.
   * `points` are the shape's corners when the drag began. Applied on release.
   */
  let cornerDrag: { handle: Handle; to: Point; points: Point[] } | null = null
  /** Clicks in a row on corners, so a double-click only removes a corner if both clicks hit one. */
  let cornerClicks = 0
  /** How far the selected shape has been dragged, in photo pixels. Applied on release. */
  let dragOffset: Point | null = null
  /** What a mouse is over while the select tool is idle. */
  let over: 'nothing' | 'shape' | 'selected' | 'handle' = $state('nothing')

  const cursor = $derived.by(() => {
    if (mode === 'pan') return 'grabbing'
    if (spaceHeld || (editor.tool === 'hand' && !editor.pickingLayerId)) return 'grab'
    if (mode === 'drag' || mode === 'corner') return 'move'
    if (editor.tool === 'select' && !editor.pickingLayerId) {
      return over === 'selected' ? 'move' : over === 'shape' || over === 'handle' ? 'pointer' : 'default'
    }
    return 'crosshair'
  })

  // --- Rendering -----------------------------------------------------------

  let frame = 0
  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(draw)
  }

  // Redraw whenever anything drawn on the canvas changes.
  $effect(() => {
    void editor.doc
    void editor.draft
    void editor.activeLayerId
    void editor.selectedShapeId
    void editor.selectedCorner
    void editor.outlines
    void editor.pickingLayerId
    requestDraw()
  })

  // Clear transient state when the tool or picking mode changes.
  $effect(() => {
    void editor.tool
    void editor.pickingLayerId
    candidate = null
    stroke = []
    strokeTip = null
    pickPreview = null
    cornerDrag = null
    requestDraw()
  })

  function layerPath(layer: Layer): Path2D {
    const path = new Path2D()
    for (const shape of layer.shapes) {
      shape.points.forEach((p, i) => (i === 0 ? path.moveTo(p.x, p.y) : path.lineTo(p.x, p.y)))
      path.closePath()
    }
    return path
  }

  function draw() {
    frame = 0
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    drawScene(view)

    // Screen space.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawLoupe()
    if (pointerType === 'mouse') drawPickPreview()
  }

  /** The document as it would be if the drag in progress ended now. */
  function previewDoc(): Doc {
    const id = editor.selectedShapeId
    if (id && dragOffset) return moveShape(editor.doc, id, dragOffset.x, dragOffset.y, photoSize)
    if (id && cornerDrag && cornerDragValid()) {
      const { handle, to } = cornerDrag
      return handle.kind === 'corner'
        ? moveCorner(editor.doc, id, handle.index, to)
        : insertCorner(editor.doc, id, handle.index, to)
    }
    return editor.doc
  }

  /** False if the shape changed under the drag, e.g. by undoing with the keyboard. */
  function cornerDragValid(): boolean {
    return cornerDrag !== null && editor.selectedShape?.points === cornerDrag.points
  }

  /** Draw the photo, layers and polygon in progress through view `v`. */
  function drawScene(v: View) {
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.x, dpr * v.y)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(photo, 0, 0)

    const px = 1 / v.scale // one screen pixel, in photo pixels
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'

    // Layers bottom to top. Each layer fills as one path so its overlapping
    // shapes merge into a single flat colour.
    const selectedId = editor.selectedShapeId
    const doc = previewDoc()
    for (const layer of doc.layers) {
      if (!layer.visible || layer.shapes.length === 0) continue
      const path = layerPath(layer)
      ctx.globalAlpha = layer.opacity
      ctx.fillStyle = layer.color
      ctx.fill(path)
      ctx.globalAlpha = 1
      if (editor.outlines) {
        ctx.lineWidth = 1.25 * px
        ctx.strokeStyle = inkFor(layer.color)
        ctx.stroke(path)
      }
    }

    // The active layer's shapes are always outlined, on top of everything.
    const active = doc.layers.find((l) => l.id === editor.activeLayerId)
    if (active && active.visible && active.shapes.length > 0) {
      ctx.lineWidth = 2 * px
      ctx.strokeStyle = ACCENT
      ctx.stroke(layerPath(active))
    }

    // The selected shape gets a heavier outline and shows its corners.
    const selected = active?.shapes.find((s) => s.id === selectedId)
    if (active && selected) {
      ctx.lineWidth = 3.5 * px
      ctx.stroke(layerPath({ ...active, shapes: [selected] }))
      const dragged = cornerDrag?.to
      if (editor.tool === 'select' && !editor.pickingLayerId && mode !== 'drag' && mode !== 'corner') {
        for (const h of shapeHandles(selected.points, handleRadius())) {
          if (h.kind === 'midpoint') dot(h.at, 3.5 * px, ACCENT, px)
        }
      }
      selected.points.forEach((p, i) => {
        const isDragged = dragged && p.x === dragged.x && p.y === dragged.y
        // On touch the loupe's crosshair marks the spot; a dot would hide it.
        if (isDragged && pointerType !== 'mouse') return
        const highlight = isDragged || (!dragged && i === editor.selectedCorner)
        dot(p, (highlight ? 7 : 5) * px, highlight ? ACCENT : '#ffffff', px)
      })
    }

    drawDraft(px)
    drawStroke(px)
  }

  const LOUPE_RADIUS = 60
  /** How far above the finger the loupe's centre sits. */
  const LOUPE_OFFSET = 110
  const LOUPE_ZOOM = 3

  /**
   * Touch and pen only: a magnified view, offset above the finger, of the spot
   * where the corner being placed or dragged will land or the colour will be sampled.
   */
  function drawLoupe() {
    if (!ctx || pointerType === 'mouse') return
    const focus =
      mode === 'place'
        ? candidate
        : mode === 'draw'
          ? strokeTip
          : mode === 'corner' && cornerDrag
            ? cornerDrag.to
            : mode === 'pick' && pickPreview
              ? screenToWorld(view, pickPreview.at)
              : null
    if (!focus) return

    const at = worldToScreen(view, focus)
    const r = LOUPE_RADIUS
    const margin = 8
    // Above the finger, or below it when there's no room at the top.
    let cy = at.y - LOUPE_OFFSET
    if (cy - r < margin) cy = at.y + LOUPE_OFFSET
    const cx = Math.min(viewport.width - r - margin, Math.max(r + margin, at.x))

    // Magnify relative to the current zoom, without going absurdly far in.
    const scale = Math.max(view.scale * 1.5, Math.min(view.scale * LOUPE_ZOOM, 16))
    const loupeView: View = { scale, x: cx - focus.x * scale, y: cy - focus.y * scale }

    const dpr = window.devicePixelRatio || 1
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.clip()
    ctx.fillStyle = '#1e1f22'
    ctx.fill()
    drawScene(loupeView)
    ctx.restore()

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    // Rim: the sampled colour when picking, otherwise white.
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    if (mode === 'pick' && pickPreview) {
      ctx.lineWidth = 10
      ctx.strokeStyle = pickPreview.color
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(cx, cy, r + 5, 0, Math.PI * 2)
      ctx.lineWidth = 1.5
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
    } else {
      ctx.lineWidth = 3
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2)
    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)'
    ctx.stroke()

    // Crosshair with a gap at the exact spot.
    const gap = 4
    const arm = 14
    const segments: [number, number, number, number][] = [
      [cx - gap - arm, cy, cx - gap, cy],
      [cx + gap, cy, cx + gap + arm, cy],
      [cx, cy - gap - arm, cx, cy - gap],
      [cx, cy + gap, cx, cy + gap + arm],
    ]
    for (const [width, color] of [
      [3, 'rgba(0, 0, 0, 0.6)'],
      [1.5, '#ffffff'],
    ] as const) {
      ctx.beginPath()
      for (const [x0, y0, x1, y1] of segments) {
        ctx.moveTo(x0, y0)
        ctx.lineTo(x1, y1)
      }
      ctx.lineWidth = width
      ctx.strokeStyle = color
      ctx.stroke()
    }
  }

  function closeRadius() {
    return pointerType === 'mouse' ? 12 : 24
  }

  /** Whether a screen point would close the polygon being drawn. */
  function closesDraft(screen: Point): boolean {
    const draft = editor.draft
    return draft.length >= 3 && distance(worldToScreen(view, draft[0]), screen) <= closeRadius()
  }

  function drawDraft(px: number) {
    if (!ctx) return
    const draft = editor.draft
    const hovering =
      hover && pointerType === 'mouse' && mode === 'none' && editor.tool === 'polygon' && !editor.pickingLayerId && !spaceHeld
    // Where the next corner would go: the corner being placed, or the hovering mouse.
    const nextScreen = candidate ? worldToScreen(view, candidate) : hovering ? hover : null
    const closing = nextScreen !== null && closesDraft(nextScreen)
    const next = nextScreen && !closing ? screenToWorld(view, nextScreen) : null

    if (draft.length === 0 && !candidate) return

    // Preview fill of the shape so far, in the active layer's colour.
    const fillPoints = next ? [...draft, next] : draft
    if (fillPoints.length >= 3 && editor.activeLayer) {
      ctx.beginPath()
      fillPoints.forEach((p, i) => (i === 0 ? ctx!.moveTo(p.x, p.y) : ctx!.lineTo(p.x, p.y)))
      ctx.closePath()
      ctx.globalAlpha = 0.35
      ctx.fillStyle = editor.activeLayer.color
      ctx.fill()
      ctx.globalAlpha = 1
    }

    // Edges placed so far.
    ctx.strokeStyle = ACCENT
    ctx.lineWidth = 2 * px
    if (draft.length > 1) {
      ctx.beginPath()
      draft.forEach((p, i) => (i === 0 ? ctx!.moveTo(p.x, p.y) : ctx!.lineTo(p.x, p.y)))
      ctx.stroke()
    }

    // Dashed edges to the next corner, and back to the first.
    if (draft.length > 0 && (next || closing)) {
      const last = draft[draft.length - 1]
      const to = closing ? draft[0] : next!
      ctx.setLineDash([6 * px, 4 * px])
      ctx.beginPath()
      ctx.moveTo(last.x, last.y)
      ctx.lineTo(to.x, to.y)
      if (next && draft.length >= 2) {
        ctx.globalAlpha = 0.5
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(next.x, next.y)
        ctx.lineTo(draft[0].x, draft[0].y)
      }
      ctx.stroke()
      ctx.globalAlpha = 1
      ctx.setLineDash([])
    }

    // Corners.
    draft.forEach((p, i) => {
      const isFirst = i === 0 && draft.length >= 3
      dot(p, (isFirst ? 7 : 4.5) * px, isFirst && closing ? '#ffffff' : ACCENT, px)
    })
    // On touch the loupe's crosshair marks the spot; a dot would hide it.
    if (candidate && !closing && pointerType === 'mouse') dot(candidate, 6 * px, '#ffffff', px)
  }

  function drawStroke(px: number) {
    if (!ctx || stroke.length === 0) return
    const last = stroke[stroke.length - 1]
    const points =
      strokeTip && (strokeTip.x !== last.x || strokeTip.y !== last.y) ? [...stroke, strokeTip] : stroke

    // Preview fill of the outline so far, in the active layer's colour.
    if (points.length >= 3 && editor.activeLayer) {
      ctx.beginPath()
      points.forEach((p, i) => (i === 0 ? ctx!.moveTo(p.x, p.y) : ctx!.lineTo(p.x, p.y)))
      ctx.closePath()
      ctx.globalAlpha = 0.35
      ctx.fillStyle = editor.activeLayer.color
      ctx.fill()
      ctx.globalAlpha = 1
    }

    // Drawn stroke so far, plus a dashed closing edge back to the start.
    if (points.length > 1) {
      ctx.strokeStyle = ACCENT
      ctx.lineWidth = 2 * px
      ctx.beginPath()
      points.forEach((p, i) => (i === 0 ? ctx!.moveTo(p.x, p.y) : ctx!.lineTo(p.x, p.y)))
      ctx.stroke()

      const tip = points[points.length - 1]
      ctx.setLineDash([6 * px, 4 * px])
      ctx.globalAlpha = 0.6
      ctx.beginPath()
      ctx.moveTo(tip.x, tip.y)
      ctx.lineTo(points[0].x, points[0].y)
      ctx.stroke()
      ctx.globalAlpha = 1
      ctx.setLineDash([])
    }

    dot(points[0], 4.5 * px, ACCENT, px)
  }

  function dot(p: Point, r: number, fill: string, px: number) {
    if (!ctx) return
    ctx.beginPath()
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = 1.5 * px
    ctx.strokeStyle = '#1e1f22'
    ctx.stroke()
  }

  function drawPickPreview() {
    if (!ctx || !pickPreview) return
    const { at, color } = pickPreview
    // Show the colour above the finger so it isn't hidden; below if too close to the top.
    const offset = pointerType === 'mouse' ? 44 : 76
    const cy = at.y - offset < 32 ? at.y + offset : at.y - offset
    ctx.beginPath()
    ctx.arc(at.x, cy, 26, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#ffffff'
    ctx.stroke()
    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)'
    ctx.stroke()
    // Target ring at the sampled spot.
    ctx.beginPath()
    ctx.arc(at.x, at.y, 6, 0, Math.PI * 2)
    ctx.lineWidth = 2
    ctx.strokeStyle = '#ffffff'
    ctx.stroke()
  }

  // --- View ----------------------------------------------------------------

  function setView(next: View, userAction = true) {
    view = keepInView(next, photoSize, viewport)
    if (userAction) fitted = false
    requestDraw()
  }

  function fit() {
    if (!viewport.width || !viewport.height) return
    setView(fitView(photoSize, viewport), false)
    fitted = true
  }

  function limits() {
    return scaleLimits(photoSize, viewport)
  }

  function zoomBy(factor: number) {
    setView(zoomAt(view, { x: viewport.width / 2, y: viewport.height / 2 }, factor, limits()))
  }

  // Re-fit whenever a new photo is loaded.
  $effect(() => {
    void photo
    fit()
  })

  // --- Pointer gestures ----------------------------------------------------
  // One pointer uses the current tool; two pointers always pinch-zoom and pan.

  function localPoint(e: { clientX: number; clientY: number }): Point {
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  /** A photo point clamped to the photo's edges. */
  function toPhoto(screen: Point): Point {
    const p = screenToWorld(view, screen)
    return {
      x: Math.min(photoSize.width, Math.max(0, p.x)),
      y: Math.min(photoSize.height, Math.max(0, p.y)),
    }
  }

  function samplePick(screen: Point) {
    // Average over a few screen pixels' worth of photo, whatever the zoom.
    const radius = Math.min(12, Math.max(1, Math.round(4 / view.scale)))
    const color = editor.sampleColor(screenToWorld(view, screen), radius)
    pickPreview = color ? { at: screen, color } : null
    requestDraw()
  }

  /** How far from a shape's edge still counts as touching it, in photo pixels. */
  function hitTolerance() {
    return (pointerType === 'mouse' ? 4 : 14) / view.scale
  }

  /** How far from a corner or midpoint handle still grabs it, in photo pixels. */
  function handleRadius() {
    return (pointerType === 'mouse' ? 10 : 24) / view.scale
  }

  function selectedHandleAt(p: Point): Handle | null {
    const points = editor.selectedShape?.points
    return points ? handleAt(points, p, handleRadius()) : null
  }

  function onSelectedShape(p: Point): boolean {
    const points = editor.selectedShape?.points
    return !!points && (containsPoint(points, p) || distanceToOutline(points, p) <= hitTolerance())
  }

  function updateOver(screen: Point) {
    const p = screenToWorld(view, screen)
    if (selectedHandleAt(p)) over = 'handle'
    else if (onSelectedShape(p)) over = 'selected'
    else over = shapeAt(editor.doc, p, hitTolerance()) ? 'shape' : 'nothing'
  }

  /** Forget the gesture in progress without applying it. */
  function cancelGesture() {
    candidate = null
    stroke = []
    strokeTip = null
    pickPreview = null
    press = null
    dragOffset = null
    cornerDrag = null
    cornerClicks = 0
  }

  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return
    e.preventDefault()
    // Take focus off any panel button or field, so Enter and other keys act on the drawing.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    canvas.setPointerCapture(e.pointerId)
    const p = localPoint(e)
    pointers.set(e.pointerId, p)
    pointerType = e.pointerType

    if (pointers.size === 2) {
      // A second finger turns any one-finger action into a pinch; nothing gets placed.
      mode = 'pinch'
      cancelGesture()
      requestDraw()
      return
    }
    if (pointers.size > 2 || mode !== 'none') return

    if (e.button === 1 || spaceHeld || (editor.tool === 'hand' && !editor.pickingLayerId)) {
      mode = 'pan'
    } else if (editor.pickingLayerId) {
      mode = 'pick'
      samplePick(p)
    } else if (editor.tool === 'select') {
      mode = 'press'
      const at = screenToWorld(view, p)
      press = { at: p, onSelected: onSelectedShape(at), handle: selectedHandleAt(at) }
      // Show the touch-sized handles if this is the first touch.
      requestDraw()
    } else if (editor.tool === 'polygon') {
      if (!editor.activeLayer) {
        editor.message = 'Add a layer first.'
        mode = 'idle'
        return
      }
      mode = 'place'
      candidate = toPhoto(p)
      requestDraw()
    } else if (editor.tool === 'freehand') {
      if (!editor.activeLayer) {
        editor.message = 'Add a layer first.'
        mode = 'idle'
        return
      }
      const at = toPhoto(p)
      mode = 'draw'
      stroke = [at]
      strokeTip = at
      requestDraw()
    }
  }

  function onPointerMove(e: PointerEvent) {
    const p = localPoint(e)
    if (e.pointerType === 'mouse') {
      pointerType = 'mouse'
      hover = p
      if (mode === 'none') {
        if (editor.tool === 'select') updateOver(p)
        requestDraw()
      }
    }

    const prev = pointers.get(e.pointerId)
    if (!prev) return

    if (mode === 'pinch') {
      const [idA, idB] = Array.from(pointers.keys())
      if (e.pointerId !== idA && e.pointerId !== idB) {
        pointers.set(e.pointerId, p)
        return
      }
      const a0 = pointers.get(idA)!
      const b0 = pointers.get(idB)!
      pointers.set(e.pointerId, p)
      setView(pinch(view, a0, b0, pointers.get(idA)!, pointers.get(idB)!, limits()))
      return
    }

    pointers.set(e.pointerId, p)
    if (mode === 'pan') {
      setView(panBy(view, p.x - prev.x, p.y - prev.y))
    } else if (mode === 'place') {
      candidate = toPhoto(p)
      requestDraw()
    } else if (mode === 'draw') {
      const at = toPhoto(p)
      strokeTip = at
      const last = stroke[stroke.length - 1]
      // Record points every couple of screen pixels so pausing doesn't pile up duplicates.
      if (!last || distance(last, at) * view.scale >= 2) stroke.push(at)
      requestDraw()
    } else if (mode === 'pick') {
      samplePick(p)
    } else if (press && (mode === 'press' || mode === 'drag' || mode === 'corner')) {
      if (mode === 'press' && distance(press.at, p) > (pointerType === 'mouse' ? 3 : 8)) {
        // Only the selected shape and its handles can be dragged; any other drag does nothing.
        mode = press.handle ? 'corner' : press.onSelected ? 'drag' : 'idle'
      }
      if (mode === 'drag') {
        dragOffset = { x: (p.x - press.at.x) / view.scale, y: (p.y - press.at.y) / view.scale }
        requestDraw()
      } else if (mode === 'corner' && press.handle && editor.selectedShape) {
        // Keep the corner's offset from the pointer, so it doesn't jump when grabbed off-centre.
        const { handle } = press
        const start = worldToScreen(view, handle.at)
        const to = toPhoto({ x: start.x + p.x - press.at.x, y: start.y + p.y - press.at.y })
        cornerDrag = { handle, to, points: cornerDrag?.points ?? editor.selectedShape.points }
        requestDraw()
      }
    }
  }

  /** Minimum enclosed area on screen (screen px²) to keep a freehand shape. */
  const MIN_STROKE_SCREEN_AREA = 64

  function finishStroke(points: Point[]) {
    const start = points[0]
    let maxSpan = 0
    for (const pt of points) maxSpan = Math.max(maxSpan, distance(start, pt))
    if (maxSpan * view.scale < 6) {
      editor.message = 'Drag to draw an outline.'
      return
    }
    const tolerance = freehandTolerance(points, view.scale, pointerType !== 'mouse')
    const polygon = freehandToPolygon(points, tolerance)
    const screenArea = Math.abs(signedArea(polygon)) * view.scale * view.scale
    if (!isValidPolygon(polygon) || screenArea < MIN_STROKE_SCREEN_AREA || !editor.addPolygon(polygon)) {
      editor.message = 'That outline is too small to make a shape.'
    }
  }

  function placeCorner(handle: Handle, to: Point) {
    if (handle.kind === 'corner') editor.moveCorner(handle.index, to)
    else editor.insertCorner(handle.index, to)
  }

  function onPointerUp(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return
    const p = localPoint(e)
    pointers.delete(e.pointerId)

    if (mode === 'place') {
      if (closesDraft(p)) editor.closeDraft()
      else editor.addDraftPoint(toPhoto(p))
      candidate = null
    } else if (mode === 'draw' && stroke.length > 0) {
      const at = toPhoto(p)
      const last = stroke[stroke.length - 1]
      if (at.x !== last.x || at.y !== last.y) stroke.push(at)
      finishStroke(stroke)
      stroke = []
      strokeTip = null
    } else if (mode === 'pick') {
      if (pickPreview) editor.pickColor(pickPreview.color)
      pickPreview = null
    } else if (mode === 'press' && press?.handle) {
      const { handle } = press
      if (handle.kind === 'corner') editor.selectCorner(handle.index)
      else placeCorner(handle, handle.at)
      cornerClicks = handle.kind === 'corner' ? cornerClicks + 1 : 0
    } else if (mode === 'press') {
      cornerClicks = 0
      editor.selectShape(shapeAt(editor.doc, screenToWorld(view, p), hitTolerance())?.shape.id ?? null)
    } else if (mode === 'drag' && dragOffset) {
      editor.moveSelected(dragOffset.x, dragOffset.y)
      cornerClicks = 0
    } else if (mode === 'corner' && cornerDrag) {
      if (cornerDragValid()) placeCorner(cornerDrag.handle, cornerDrag.to)
      cornerClicks = 0
    }
    press = null
    dragOffset = null
    cornerDrag = null
    if (e.pointerType === 'mouse' && editor.tool === 'select') updateOver(p)

    // After a pinch, ignore the remaining finger until it lifts too.
    mode = pointers.size === 0 ? 'none' : 'idle'
    requestDraw()
  }

  function onPointerCancel(e: PointerEvent) {
    pointers.delete(e.pointerId)
    cancelGesture()
    mode = pointers.size === 0 ? 'none' : 'idle'
    requestDraw()
  }

  function onDoubleClick() {
    if (pointerType !== 'mouse' || editor.tool !== 'select' || cornerClicks < 2) return
    cornerClicks = 0
    editor.removeSelectedCorner()
  }

  function onPointerLeave() {
    hover = null
    requestDraw()
  }

  // --- Wheel, trackpad and keyboard ----------------------------------------

  function onWheel(e: WheelEvent) {
    e.preventDefault()
    const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1
    const dx = e.deltaX * unit
    const dy = e.deltaY * unit
    if (e.ctrlKey || e.metaKey) {
      // Trackpad pinch arrives as ctrl+wheel with small deltas, so it needs more
      // sensitivity than a Cmd/Ctrl + mouse wheel.
      const sensitivity = e.ctrlKey && !e.metaKey ? 0.01 : 0.002
      setView(zoomAt(view, localPoint(e), Math.exp(-dy * sensitivity), limits()))
    } else {
      // Two-finger scroll (or a mouse wheel) pans; Shift+wheel pans sideways.
      setView(e.shiftKey && dx === 0 ? panBy(view, -dy, 0) : panBy(view, -dx, -dy))
    }
  }

  // Desktop Safari reports trackpad pinch as non-standard gesture events.
  interface GestureEvent extends UIEvent {
    scale: number
    clientX: number
    clientY: number
  }
  let gestureScale = 1

  function onGestureStart(e: Event) {
    e.preventDefault()
    gestureScale = 1
  }

  function onGestureChange(e: Event) {
    e.preventDefault()
    // On touch screens, pointer events already handle the pinch.
    if (pointers.size > 0) return
    const g = e as GestureEvent
    setView(zoomAt(view, localPoint(g), g.scale / gestureScale, limits()))
    gestureScale = g.scale
  }

  function isTyping(target: EventTarget | null) {
    return (
      target instanceof HTMLElement &&
      (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
    )
  }

  function onKeyDown(e: KeyboardEvent) {
    if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === ' ') {
      e.preventDefault()
      if (!spaceHeld) {
        spaceHeld = true
        requestDraw()
      }
    } else if (e.key === 'Escape' && mode === 'draw') {
      cancelGesture()
      mode = 'idle'
      requestDraw()
    } else if (e.key === '+' || e.key === '=') {
      zoomBy(1.25)
    } else if (e.key === '-' || e.key === '_') {
      zoomBy(0.8)
    } else if (e.key === '0') {
      fit()
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.key === ' ') {
      spaceHeld = false
      requestDraw()
    }
  }

  // --- Selected shape controls ---------------------------------------------

  /** Top layer first, matching the layers panel. */
  const otherLayers = $derived(editor.doc.layers.filter((l) => l.id !== editor.activeLayerId).reverse())

  function moveToLayer(e: Event) {
    const select = e.currentTarget as HTMLSelectElement
    const id = select.value
    select.value = ''
    // Give the keyboard back to the canvas shortcuts.
    select.blur()
    if (id) editor.moveSelectedToLayer(id)
  }

  // --- Setup ---------------------------------------------------------------

  onMount(() => {
    ctx = canvas.getContext('2d')

    const resize = new ResizeObserver(() => {
      const rect = container.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      viewport = { width: rect.width, height: rect.height }
      canvas.width = Math.round(rect.width * dpr)
      canvas.height = Math.round(rect.height * dpr)
      if (fitted) fit()
      else setView(view, false)
      requestDraw()
    })
    resize.observe(container)

    // Added by hand so they can call preventDefault (non-passive).
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('gesturestart', onGestureStart)
    canvas.addEventListener('gesturechange', onGestureChange)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    const onBlur = () => (spaceHeld = false)
    window.addEventListener('blur', onBlur)

    return () => {
      resize.disconnect()
      cancelAnimationFrame(frame)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('gesturestart', onGestureStart)
      canvas.removeEventListener('gesturechange', onGestureChange)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  })
</script>

<div class="stage" bind:this={container}>
  <canvas
    bind:this={canvas}
    style:cursor
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerCancel}
    onpointerleave={onPointerLeave}
    ondblclick={onDoubleClick}
    oncontextmenu={(e) => e.preventDefault()}
  ></canvas>

  {#if editor.pickingLayer}
    <div class="banner">
      <span class="swatch" style:background={editor.pickingLayer.color}></span>
      <span>Tap the photo to pick a color for <b>{editor.pickingLayer.name}</b></span>
      <button type="button" onclick={() => editor.cancelPicking()}>Cancel</button>
    </div>
  {:else if editor.draft.length > 0}
    <div class="banner">
      <button type="button" onclick={() => editor.cancelDraft()}>Cancel</button>
      <span class="count">{editor.draft.length} {editor.draft.length === 1 ? 'corner' : 'corners'}</span>
      <button
        type="button"
        class="done"
        disabled={editor.draft.length < 3}
        onclick={() => editor.closeDraft()}
      >
        Done
      </button>
    </div>
  {:else if editor.selectedCorner !== null}
    <div class="banner">
      <span class="count">Corner {editor.selectedCorner + 1} of {editor.selectedShape?.points.length}</span>
      <button type="button" class="danger" onclick={() => editor.removeSelectedCorner()}>Remove corner</button>
      <button type="button" onclick={() => editor.selectCorner(null)} aria-label="Deselect corner">×</button>
    </div>
  {:else if editor.selectedShape}
    <div class="banner">
      <select aria-label="Move shape to another layer" disabled={editor.doc.layers.length < 2} onchange={moveToLayer}>
        <option value="" selected>Move to layer…</option>
        {#each otherLayers as layer (layer.id)}
          <option value={layer.id}>{layer.name}</option>
        {/each}
      </select>
      <button type="button" class="danger" aria-label="Delete shape" onclick={() => editor.deleteSelected()}>Delete</button>
      <button type="button" onclick={() => editor.selectShape(null)} aria-label="Deselect shape">×</button>
    </div>
  {/if}

  <div class="zoom" role="toolbar" aria-label="Zoom">
    <button type="button" onclick={() => zoomBy(0.8)} aria-label="Zoom out">−</button>
    <button type="button" class="percent" onclick={fit} title="Fit to screen (0)">{zoomPercent}%</button>
    <button type="button" onclick={() => zoomBy(1.25)} aria-label="Zoom in">+</button>
  </div>
</div>

<style>
  .stage {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }

  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  .banner {
    position: absolute;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 0.75rem;
    /* Without this, `left: 50%` limits it to half the screen and buttons spill out. */
    width: max-content;
    max-width: calc(100% - 24px);
    padding: 0.4rem 0.4rem 0.4rem 0.75rem;
    background: var(--panel);
    border-radius: 10px;
    box-shadow: 0 2px 10px rgb(0 0 0 / 0.35);
    font-size: 0.9rem;
  }

  .banner .swatch {
    flex: none;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 2px solid rgb(255 255 255 / 0.8);
  }

  .banner .count {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .banner button,
  .banner select {
    flex: none;
    min-height: 36px;
    padding: 0 0.9rem;
    border: 0;
    border-radius: 8px;
    background: rgb(255 255 255 / 0.08);
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }

  .banner .done {
    background: var(--accent);
    color: #0d2230;
    font-weight: 600;
  }

  .banner select {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 11rem;
    /* Safari ignores min-height on its native menu button, so draw our own with a caret. */
    appearance: none;
    padding-right: 1.9rem;
    background: rgb(255 255 255 / 0.08)
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' fill='none' stroke='%23e6e3dc' stroke-width='1.75'%3E%3Cpath d='m1 1.5 5 5 5-5'/%3E%3C/svg%3E")
      no-repeat right 0.7rem center;
    text-overflow: ellipsis;
    /* Smaller text makes iOS zoom the page on focus. */
    font-size: 1rem;
  }

  .banner .danger {
    color: #ff9b9b;
  }

  .banner button:disabled,
  .banner select:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .zoom {
    position: absolute;
    right: calc(12px + env(safe-area-inset-right));
    bottom: 12px;
    display: flex;
    background: var(--panel);
    border-radius: 10px;
    box-shadow: 0 2px 10px rgb(0 0 0 / 0.35);
    overflow: hidden;
  }

  .zoom button {
    min-width: 44px;
    height: 40px;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 1.1rem;
    cursor: pointer;
  }

  .zoom button:hover {
    background: rgb(255 255 255 / 0.06);
  }

  .zoom .percent {
    min-width: 64px;
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
</style>
