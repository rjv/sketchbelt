/**
 * The view transform between photo ("world") pixels and screen (CSS) pixels:
 *   screen = world * scale + offset
 */
export interface View {
  scale: number
  x: number
  y: number
}

export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export interface ScaleLimits {
  min: number
  max: number
}

export function worldToScreen(view: View, p: Point): Point {
  return { x: p.x * view.scale + view.x, y: p.y * view.scale + view.y }
}

export function screenToWorld(view: View, p: Point): Point {
  return { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale }
}

/** The view that shows the whole photo centred in the viewport, with `padding` around it. */
export function fitView(photo: Size, viewport: Size, padding = 16): View {
  const availW = Math.max(1, viewport.width - padding * 2)
  const availH = Math.max(1, viewport.height - padding * 2)
  const scale = Math.min(availW / photo.width, availH / photo.height)
  return {
    scale,
    x: (viewport.width - photo.width * scale) / 2,
    y: (viewport.height - photo.height * scale) / 2,
  }
}

/** Zoom limits: from half the fitted size up to 8 screen pixels per photo pixel. */
export function scaleLimits(photo: Size, viewport: Size): ScaleLimits {
  const fit = fitView(photo, viewport).scale
  return { min: fit / 2, max: Math.max(8, fit * 2) }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Move and scale the view so the photo point under `from` ends up under `to`,
 * with the scale multiplied by `factor` (clamped to `limits`).
 * This is the core of both pinch-zoom and wheel-zoom.
 */
export function transformAbout(
  view: View,
  from: Point,
  to: Point,
  factor: number,
  limits: ScaleLimits,
): View {
  const anchor = screenToWorld(view, from)
  const scale = clamp(view.scale * factor, limits.min, limits.max)
  return { scale, x: to.x - anchor.x * scale, y: to.y - anchor.y * scale }
}

/** Zoom by `factor` keeping the photo point under `at` fixed on screen. */
export function zoomAt(view: View, at: Point, factor: number, limits: ScaleLimits): View {
  return transformAbout(view, at, at, factor, limits)
}

export function panBy(view: View, dx: number, dy: number): View {
  return { ...view, x: view.x + dx, y: view.y + dy }
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/**
 * Two-finger gesture: fingers moved from (a0, b0) to (a1, b1).
 * Zooms by the change in finger spread and pans with the midpoint.
 */
export function pinch(
  view: View,
  a0: Point,
  b0: Point,
  a1: Point,
  b1: Point,
  limits: ScaleLimits,
): View {
  const d0 = distance(a0, b0)
  const factor = d0 > 0 ? distance(a1, b1) / d0 : 1
  return transformAbout(view, midpoint(a0, b0), midpoint(a1, b1), factor, limits)
}

/** Keep at least `margin` screen pixels of the photo inside the viewport, so it can't be lost off-screen. */
export function keepInView(view: View, photo: Size, viewport: Size, margin = 64): View {
  const w = photo.width * view.scale
  const h = photo.height * view.scale
  const mx = Math.min(margin, w, viewport.width)
  const my = Math.min(margin, h, viewport.height)
  return {
    ...view,
    x: clamp(view.x, mx - w, viewport.width - mx),
    y: clamp(view.y, my - h, viewport.height - my),
  }
}
