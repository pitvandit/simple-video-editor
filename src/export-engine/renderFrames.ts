import { composeFrame, type ComposeLayer } from '@/composition'
import { collectActiveClips, visualLayers } from '@/preview-engine/activeClips'
import { useMediaRuntimeStore } from '@/state'
import type { Project } from '@/types'
import { throwIfAborted } from './abort'

const MAX_ELEMENTS = 4

export class FrameRenderer {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly host: HTMLDivElement
  private readonly videos = new Map<string, HTMLVideoElement>()
  readonly warnings: string[] = []

  constructor(project: Project) {
    this.canvas = document.createElement('canvas')
    this.canvas.width = project.settings.width
    this.canvas.height = project.settings.height
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) {
      throw new Error('Nie udało się utworzyć canvas eksportu.')
    }
    this.ctx = ctx
    this.host = document.createElement('div')
    this.host.setAttribute('aria-hidden', 'true')
    this.host.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;overflow:hidden'
    document.body.appendChild(this.host)
  }

  async renderJpeg(project: Project, time: number, signal: AbortSignal): Promise<Uint8Array> {
    throwIfAborted(signal)
    const active = collectActiveClips(project, time)
    const visuals = visualLayers(active)
    const layers: ComposeLayer[] = []
    const used = new Set<string>()

    for (const item of visuals) {
      throwIfAborted(signal)
      const video = await this.prepareVideo(item.clip.id, item.clip.sourceId, item.sourceTime)
      if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
        continue
      }
      used.add(item.clip.id)
      layers.push({
        image: video,
        sourceWidth: video.videoWidth,
        sourceHeight: video.videoHeight,
        clip: item.clip,
        opacity: item.opacity,
        fadeToBlack: item.fadeToBlack,
      })
    }

    this.releaseUnused(used)
    composeFrame({ ctx: this.ctx, settings: project.settings, layers })

    const blob = await new Promise<Blob>((resolve, reject) => {
      this.canvas.toBlob(
        (result) => {
          if (result) {
            resolve(result)
          } else {
            reject(new Error('Nie udało się zakodować klatki podglądu.'))
          }
        },
        'image/jpeg',
        0.92,
      )
    })

    return new Uint8Array(await blob.arrayBuffer())
  }

  dispose(): void {
    for (const video of this.videos.values()) {
      video.pause()
      video.removeAttribute('src')
      video.load()
      video.remove()
    }
    this.videos.clear()
    this.host.remove()
  }

  private async prepareVideo(
    key: string,
    sourceId: string,
    sourceTime: number,
  ): Promise<HTMLVideoElement | null> {
    const runtime = useMediaRuntimeStore.getState().records[sourceId]
    if (!runtime?.objectUrl) {
      this.warn(`Pominięto warstwę bez lokalnego pliku źródłowego.`)
      return null
    }

    let video = this.videos.get(key)
    if (!video) {
      if (this.videos.size >= MAX_ELEMENTS) {
        this.evictOldest(key)
      }
      video = document.createElement('video')
      video.preload = 'auto'
      video.muted = true
      video.playsInline = true
      video.crossOrigin = 'anonymous'
      video.src = runtime.objectUrl
      this.host.appendChild(video)
      this.videos.set(key, video)
    }

    try {
      if (video.readyState < 1) {
        await waitFor(video, 'loadedmetadata')
      }

      if (Math.abs(video.currentTime - sourceTime) > 0.01) {
        video.currentTime = Math.max(0, sourceTime)
        await waitFor(video, 'seeked')
      }

      if (video.readyState < 2) {
        await waitFor(video, 'loadeddata')
      }
    } catch (error) {
      this.warn(
        error instanceof Error
          ? error.message
          : 'Nie udało się odczytać klatki źródła. Format może być nieobsługiwany.',
      )
      return null
    }

    return video
  }

  private releaseUnused(active: Set<string>): void {
    for (const [key, video] of this.videos) {
      if (!active.has(key)) {
        video.pause()
      }
    }
  }

  private evictOldest(keepKey: string): void {
    const first = [...this.videos.keys()].find((key) => key !== keepKey)
    if (!first) {
      return
    }
    const video = this.videos.get(first)
    if (!video) {
      return
    }
    video.pause()
    video.removeAttribute('src')
    video.load()
    video.remove()
    this.videos.delete(first)
  }

  private warn(message: string): void {
    if (!this.warnings.includes(message)) {
      this.warnings.push(message)
    }
  }
}

function waitFor(
  element: HTMLMediaElement,
  eventName: 'loadedmetadata' | 'loadeddata' | 'seeked',
  timeoutMs = 4000,
): Promise<void> {
  if (eventName === 'loadedmetadata' && element.readyState >= 1) {
    return Promise.resolve()
  }
  if (eventName === 'loadeddata' && element.readyState >= 2) {
    return Promise.resolve()
  }

  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup()
      reject(new Error('Przekroczono czas oczekiwania na klatkę źródła.'))
    }, timeoutMs)

    const onEvent = () => {
      cleanup()
      resolve()
    }

    const onError = () => {
      cleanup()
      reject(new Error('Przeglądarka nie potrafi zdekodować tego źródła wideo.'))
    }

    const cleanup = () => {
      window.clearTimeout(timer)
      element.removeEventListener(eventName, onEvent)
      element.removeEventListener('error', onError)
    }

    element.addEventListener(eventName, onEvent)
    element.addEventListener('error', onError)
  })
}
