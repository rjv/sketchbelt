/** Longest side, in pixels, that a loaded photo is scaled down to. */
export const MAX_PHOTO_SIDE = 2048

export interface Size {
  width: number
  height: number
}

/** Scale a size down (never up) so its longest side is at most `max`, keeping the aspect ratio. */
export function fitWithin(size: Size, max: number): Size {
  const scale = Math.min(1, max / Math.max(size.width, size.height))
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  }
}

export type PhotoLoadErrorReason = 'not-image' | 'decode'

export class PhotoLoadError extends Error {
  readonly reason: PhotoLoadErrorReason

  constructor(reason: PhotoLoadErrorReason) {
    super(
      reason === 'not-image'
        ? "That file isn't an image."
        : "This browser can't read that image. Try a JPEG or PNG.",
    )
    this.reason = reason
  }
}

/**
 * Decode an image file and return it as a canvas, scaled down to MAX_PHOTO_SIDE.
 *
 * Decoding goes through an <img> element so camera photos are rotated according
 * to their EXIF orientation in every supported browser.
 */
export async function loadPhoto(file: Blob): Promise<HTMLCanvasElement> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new PhotoLoadError('not-image')
  }

  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      throw new PhotoLoadError('decode')
    }

    const size = fitWithin({ width: img.naturalWidth, height: img.naturalHeight }, MAX_PHOTO_SIDE)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    // The magic wand will read pixels from this canvas later.
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new PhotoLoadError('decode')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, size.width, size.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Encode a loaded photo for storage. PNG, so its pixels come back unchanged. */
export function encodePhoto(photo: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    photo.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't encode the photo"))), 'image/png')
  })
}

/** Find the first image file in a list of files or data-transfer items (drop or paste). */
export function firstImageFile(data: DataTransfer | null): File | null {
  if (!data) return null
  for (const file of Array.from(data.files)) {
    if (file.type.startsWith('image/')) return file
  }
  for (const item of Array.from(data.items)) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) return file
    }
  }
  return null
}
