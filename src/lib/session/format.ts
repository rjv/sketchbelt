import type { Doc, Layer, Shape } from '../doc/model'
import type { Point } from '../view/viewport'

/**
 * Tools the user can have selected. "select" picks and moves shapes; "polygon"
 * places corners; "freehand" draws an outline; "hand" pans.
 */
export const TOOLS = ['select', 'polygon', 'freehand', 'hand'] as const
export type Tool = (typeof TOOLS)[number]

/** Everything about a session except its photo. Undo history is deliberately left out. */
export interface SessionState {
  doc: Doc
  activeLayerId: string | null
  tool: Tool
  /** Corners of an unfinished polygon. */
  draft: Point[]
  outlines: boolean
}

/**
 * Version of the stored format. When it changes, bump this and convert older
 * records in `parseSession`.
 */
export const SESSION_VERSION = 1

export interface SessionRecord extends SessionState {
  version: typeof SESSION_VERSION
  /** Milliseconds since the epoch. */
  savedAt: number
}

export function serializeSession(state: SessionState, savedAt: number): SessionRecord {
  const { doc, activeLayerId, tool, draft, outlines } = state
  return { version: SESSION_VERSION, savedAt, doc, activeLayerId, tool, draft, outlines }
}

/**
 * Read a stored record. Throws if the drawing itself is damaged or from an unknown
 * version; a bad setting (tool, outlines) just falls back to its default.
 */
export function parseSession(value: unknown): SessionState {
  const record = object(value, 'session')
  if (record.version !== SESSION_VERSION) fail('version')
  const doc: Doc = { layers: array(object(record.doc, 'doc').layers, 'layers').map(parseLayer) }
  return {
    doc,
    activeLayerId: typeof record.activeLayerId === 'string' ? record.activeLayerId : null,
    tool: TOOLS.find((t) => t === record.tool) ?? 'polygon',
    draft: array(record.draft, 'draft').map(parsePoint),
    outlines: typeof record.outlines === 'boolean' ? record.outlines : true,
  }
}

function parseLayer(value: unknown): Layer {
  const layer = object(value, 'layer')
  const color = string(layer.color, 'color')
  if (!/^#[0-9a-f]{6}$/i.test(color)) fail('color')
  return {
    id: string(layer.id, 'layer id'),
    name: string(layer.name, 'layer name'),
    color,
    opacity: Math.min(1, Math.max(0, number(layer.opacity, 'opacity'))),
    visible: layer.visible !== false,
    shapes: array(layer.shapes, 'shapes').map(parseShape),
  }
}

function parseShape(value: unknown): Shape {
  const shape = object(value, 'shape')
  return { id: string(shape.id, 'shape id'), points: array(shape.points, 'points').map(parsePoint) }
}

function parsePoint(value: unknown): Point {
  const p = object(value, 'point')
  return { x: number(p.x, 'x'), y: number(p.y, 'y') }
}

function fail(what: string): never {
  throw new Error(`Saved session is unreadable: bad ${what}`)
}

function object(value: unknown, what: string): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : fail(what)
}

function array(value: unknown, what: string): unknown[] {
  return Array.isArray(value) ? value : fail(what)
}

function string(value: unknown, what: string): string {
  return typeof value === 'string' ? value : fail(what)
}

function number(value: unknown, what: string): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fail(what)
}
