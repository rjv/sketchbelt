<script lang="ts">
  import { onMount } from 'svelte'
  import {
    fitView,
    keepInView,
    panBy,
    pinch,
    scaleLimits,
    zoomAt,
    type Point,
    type Size,
    type View,
  } from '../lib/view/viewport'

  let { photo }: { photo: HTMLCanvasElement } = $props()

  let container: HTMLDivElement
  let canvas: HTMLCanvasElement
  let ctx: CanvasRenderingContext2D | null = null

  let viewport: Size = { width: 0, height: 0 }
  let view: View = $state({ scale: 1, x: 0, y: 0 })
  /** True until the user zooms or pans; while true, resizing re-fits the photo. */
  let fitted = true
  let panning = $state(false)

  const photoSize = $derived<Size>({ width: photo.width, height: photo.height })
  const zoomPercent = $derived(Math.round(view.scale * 100))

  // --- Rendering -----------------------------------------------------------

  let frame = 0
  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(draw)
  }

  function draw() {
    frame = 0
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.x, dpr * view.y)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(photo, 0, 0)
  }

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
  // One pointer pans (until drawing tools exist; then it will use the current tool).
  // Two pointers always pinch-zoom and pan.

  const pointers = new Map<number, Point>()

  function localPoint(e: { clientX: number; clientY: number }): Point {
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, localPoint(e))
    panning = true
    e.preventDefault()
  }

  function onPointerMove(e: PointerEvent) {
    const prev = pointers.get(e.pointerId)
    if (!prev) return
    const next = localPoint(e)

    if (pointers.size >= 2) {
      const [idA, idB] = Array.from(pointers.keys())
      if (e.pointerId !== idA && e.pointerId !== idB) {
        pointers.set(e.pointerId, next)
        return
      }
      const a0 = pointers.get(idA)!
      const b0 = pointers.get(idB)!
      pointers.set(e.pointerId, next)
      const a1 = pointers.get(idA)!
      const b1 = pointers.get(idB)!
      setView(pinch(view, a0, b0, a1, b1, limits()))
    } else {
      pointers.set(e.pointerId, next)
      setView(panBy(view, next.x - prev.x, next.y - prev.y))
    }
  }

  function onPointerUp(e: PointerEvent) {
    pointers.delete(e.pointerId)
    if (pointers.size === 0) panning = false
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
    return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  }

  function onKeyDown(e: KeyboardEvent) {
    if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === '+' || e.key === '=') {
      zoomBy(1.25)
    } else if (e.key === '-' || e.key === '_') {
      zoomBy(0.8)
    } else if (e.key === '0') {
      fit()
    }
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

    return () => {
      resize.disconnect()
      cancelAnimationFrame(frame)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('gesturestart', onGestureStart)
      canvas.removeEventListener('gesturechange', onGestureChange)
      window.removeEventListener('keydown', onKeyDown)
    }
  })
</script>

<div class="stage" bind:this={container}>
  <canvas
    bind:this={canvas}
    class:grabbing={panning}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerUp}
    oncontextmenu={(e) => e.preventDefault()}
  ></canvas>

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
    cursor: grab;
  }


  .grabbing {
    cursor: grabbing;
  }

  .zoom {
    position: absolute;
    right: calc(12px + env(safe-area-inset-right));
    bottom: calc(12px + env(safe-area-inset-bottom));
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
