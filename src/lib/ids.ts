let counter = 0

/**
 * A unique-enough id for layers and shapes.
 * (crypto.randomUUID is unavailable on plain-HTTP dev servers reached over Wi-Fi.)
 */
export function newId(): string {
  counter += 1
  return `${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}
