import type { Clip, ProjectSettings } from '@/types'
import { layoutClipLayer } from './layout'

export interface ComposeLayer {
  image: CanvasImageSource
  sourceWidth: number
  sourceHeight: number
  clip: Clip
  opacity: number
  fadeToBlack: number
}

export interface ComposeFrameInput {
  ctx: CanvasRenderingContext2D
  settings: ProjectSettings
  layers: ComposeLayer[]
}

export function composeFrame({ ctx, settings, layers }: ComposeFrameInput): void {
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.fillStyle = settings.backgroundColor
  ctx.fillRect(0, 0, settings.width, settings.height)

  for (const layer of layers) {
    drawLayer(ctx, settings, layer)
  }

  ctx.restore()
}

function drawLayer(
  ctx: CanvasRenderingContext2D,
  settings: ProjectSettings,
  layer: ComposeLayer,
): void {
  const layout = layoutClipLayer(layer.clip, layer.sourceWidth, layer.sourceHeight, settings)
  const opacity = Math.max(0, Math.min(1, layer.opacity * layer.clip.opacity))

  ctx.save()
  ctx.globalAlpha = opacity
  ctx.translate(layout.dest.x + layout.dest.width / 2, layout.dest.y + layout.dest.height / 2)
  ctx.rotate((layout.rotation * Math.PI) / 180)
  ctx.drawImage(
    layer.image,
    layout.source.x,
    layout.source.y,
    layout.source.width,
    layout.source.height,
    -layout.dest.width / 2,
    -layout.dest.height / 2,
    layout.dest.width,
    layout.dest.height,
  )
  ctx.restore()

  if (layer.fadeToBlack > 0) {
    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.fadeToBlack))
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, settings.width, settings.height)
    ctx.restore()
  }
}

export interface Compositor {
  readonly backend: 'canvas2d' | 'webgl'
  compose: (input: Omit<ComposeFrameInput, 'ctx'> & { ctx: CanvasRenderingContext2D }) => void
}

export function createCanvasCompositor(): Compositor {
  return {
    backend: 'canvas2d',
    compose: composeFrame,
  }
}
