import type { Clip, FitMode, ProjectSettings } from '@/types'

export interface SourceRect {
  x: number
  y: number
  width: number
  height: number
}

export interface DestRect {
  x: number
  y: number
  width: number
  height: number
}

export interface LayerLayout {
  source: SourceRect
  dest: DestRect
  rotation: number
}

function fitScale(
  fitMode: FitMode,
  sourceWidth: number,
  sourceHeight: number,
  canvasWidth: number,
  canvasHeight: number,
): number {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return 1
  }

  if (fitMode === 'original') {
    return 1
  }

  const scaleX = canvasWidth / sourceWidth
  const scaleY = canvasHeight / sourceHeight
  return fitMode === 'fill' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY)
}

export function layoutClipLayer(
  clip: Clip,
  sourceWidth: number,
  sourceHeight: number,
  settings: Pick<ProjectSettings, 'width' | 'height'>,
): LayerLayout {
  const cropLeft = Math.max(0, clip.crop.left)
  const cropTop = Math.max(0, clip.crop.top)
  const cropRight = Math.max(0, clip.crop.right)
  const cropBottom = Math.max(0, clip.crop.bottom)
  const croppedWidth = Math.max(1, sourceWidth - cropLeft - cropRight)
  const croppedHeight = Math.max(1, sourceHeight - cropTop - cropBottom)
  const baseScale = fitScale(
    clip.fitMode,
    croppedWidth,
    croppedHeight,
    settings.width,
    settings.height,
  )
  const scale = baseScale * clip.scale
  const width = croppedWidth * scale
  const height = croppedHeight * scale

  return {
    source: {
      x: cropLeft,
      y: cropTop,
      width: croppedWidth,
      height: croppedHeight,
    },
    dest: {
      x: (settings.width - width) / 2 + clip.positionX,
      y: (settings.height - height) / 2 + clip.positionY,
      width,
      height,
    },
    rotation: clip.rotation,
  }
}
