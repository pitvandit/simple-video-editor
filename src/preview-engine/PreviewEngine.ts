import { clipSpeed, composeFrame, type ComposeLayer } from '@/composition'
import { useMediaRuntimeStore, useProjectStore } from '@/state'
import type { Clip, Project } from '@/types'
import { audibleClips, collectActiveClips, timelineDuration, visualLayers } from './activeClips'
import { MediaPool } from './mediaPool'

const DRIFT_SECONDS = 0.08
const WARM_AHEAD_SECONDS = 0.85

export class PreviewEngine {
  private readonly canvas: HTMLCanvasElement
  private readonly pool: MediaPool
  private project: Project | null = null
  private playhead = 0
  private playing = false
  private raf = 0
  private lastTick = 0
  private renderToken = 0
  private onPlayhead: ((time: number) => void) | null = null
  private onEnded: (() => void) | null = null

  constructor(canvas: HTMLCanvasElement, host: HTMLDivElement) {
    this.canvas = canvas
    this.pool = new MediaPool(host)
  }

  setCallbacks(onPlayhead: (time: number) => void, onEnded: () => void): void {
    this.onPlayhead = onPlayhead
    this.onEnded = onEnded
  }

  setProject(project: Project): void {
    this.project = project
    this.syncCanvasSize()
    if (!this.playing) {
      void this.renderFrame(this.playhead, false)
    }
  }

  setPlayhead(time: number): void {
    this.playhead = Math.max(0, time)
    if (!this.playing) {
      void this.renderFrame(this.playhead, false)
    }
  }

  play(): void {
    if (this.playing) {
      return
    }

    const duration = this.project ? timelineDuration(this.project.clips) : 0
    if (duration <= 0) {
      return
    }

    if (this.playhead >= duration) {
      this.playhead = 0
      this.onPlayhead?.(0)
    }

    this.playing = true
    this.lastTick = performance.now()
    this.raf = requestAnimationFrame(this.tick)
  }

  pause(): void {
    this.playing = false
    if (this.raf) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    }
    this.pool.releaseUnused(new Set())
    void this.renderFrame(this.playhead, false)
  }

  dispose(): void {
    this.playing = false
    if (this.raf) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    }
    this.pool.dispose()
  }

  private readonly tick = (now: number) => {
    if (!this.playing || !this.project) {
      return
    }

    const delta = Math.max(0, (now - this.lastTick) / 1000)
    this.lastTick = now
    const duration = timelineDuration(this.project.clips)
    const next = this.playhead + delta

    if (next >= duration) {
      this.playhead = duration
      this.onPlayhead?.(duration)
      this.pause()
      this.onEnded?.()
      return
    }

    this.playhead = next
    this.onPlayhead?.(next)
    void this.renderFrame(next, true)
    this.raf = requestAnimationFrame(this.tick)
  }

  private syncCanvasSize(): void {
    if (!this.project) {
      return
    }

    if (this.canvas.width !== this.project.settings.width) {
      this.canvas.width = this.project.settings.width
    }
    if (this.canvas.height !== this.project.settings.height) {
      this.canvas.height = this.project.settings.height
    }
  }

  private async renderFrame(time: number, playing: boolean): Promise<void> {
    const token = ++this.renderToken
    const project = this.project
    const ctx = this.canvas.getContext('2d')
    if (!project || !ctx) {
      return
    }

    this.project = useProjectStore.getState().project
    this.syncCanvasSize()
    const liveProject = this.project
    const active = collectActiveClips(liveProject, time)
    const visuals = visualLayers(active)
    const audibles = audibleClips(active, liveProject.clips)
    const activeKeys = new Set<string>()
    const layers: ComposeLayer[] = []

    for (const item of visuals) {
      const media = await this.prepareMedia(
        item.clip.id,
        item.clip.sourceId,
        item.sourceTime,
        playing,
        0,
        clipSpeed(item.clip),
        playing,
      )
      if (token !== this.renderToken) {
        return
      }
      if (!media) {
        continue
      }
      activeKeys.add(item.clip.id)
      if (media.videoWidth > 0 && media.videoHeight > 0) {
        layers.push({
          image: media,
          sourceWidth: media.videoWidth,
          sourceHeight: media.videoHeight,
          clip: item.clip,
          opacity: item.opacity,
          fadeToBlack: item.fadeToBlack,
        })
      }
    }

    for (const item of audibles) {
      const volume = Math.max(0, Math.min(1, item.clip.volume * item.volume))
      const media = await this.prepareMedia(
        `audio:${item.clip.id}`,
        item.clip.sourceId,
        item.sourceTime,
        playing,
        volume,
        clipSpeed(item.clip),
        playing,
      )
      if (token !== this.renderToken) {
        return
      }
      if (media) {
        activeKeys.add(`audio:${item.clip.id}`)
      }
    }

    if (playing) {
      for (const clip of upcomingClips(liveProject.clips, time)) {
        const track = liveProject.tracks.find((item) => item.id === clip.trackId)
        const warmKey =
          clip.kind === 'audio' || track?.type === 'audio' ? `audio:${clip.id}` : clip.id
        if (activeKeys.has(warmKey) || activeKeys.has(clip.id) || activeKeys.has(`audio:${clip.id}`)) {
          continue
        }

        await this.prepareMedia(
          warmKey,
          clip.sourceId,
          clip.sourceStart,
          false,
          0,
          clipSpeed(clip),
          true,
        )
        if (token !== this.renderToken) {
          return
        }
        activeKeys.add(warmKey)
      }
    }

    this.pool.releaseUnused(activeKeys)
    composeFrame({ ctx, settings: liveProject.settings, layers })
  }

  private async prepareMedia(
    key: string,
    sourceId: string,
    sourceTime: number,
    playing: boolean,
    volume: number,
    speed: number,
    live: boolean,
  ): Promise<HTMLVideoElement | null> {
    const runtime = useMediaRuntimeStore.getState().records[sourceId]
    if (!runtime?.objectUrl) {
      return null
    }

    const element = this.pool.acquire(key, runtime.objectUrl)
    element.muted = volume <= 0
    element.volume = volume
    element.playbackRate = speed

    if (element.readyState < 1) {
      await waitForEvent(element, 'loadedmetadata')
    }

    const target = Math.max(0, sourceTime)
    const drift = Math.abs(element.currentTime - target)
    if (!playing && drift > 0.01) {
      if (!element.seeking) {
        element.currentTime = target
      }
      if (!live) {
        await waitForEvent(element, 'seeked', 160)
      }
    } else if (playing && drift > DRIFT_SECONDS * Math.max(1, speed) && !element.seeking) {
      element.currentTime = target
    }

    if (playing) {
      if (element.paused) {
        void element.play().catch(() => {
          // Playback starts only after a user gesture on Play.
        })
      }
    } else {
      element.pause()
    }

    return element
  }
}

function upcomingClips(clips: Clip[], time: number): Clip[] {
  return clips.filter(
    (clip) => clip.timelineStart > time && clip.timelineStart - time <= WARM_AHEAD_SECONDS,
  )
}

function waitForEvent(
  element: HTMLMediaElement,
  eventName: 'loadedmetadata' | 'seeked',
  timeoutMs = 400,
): Promise<void> {
  if (eventName === 'loadedmetadata' && element.readyState >= 1) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      element.removeEventListener(eventName, onEvent)
      resolve()
    }, timeoutMs)

    const onEvent = () => {
      window.clearTimeout(timer)
      element.removeEventListener(eventName, onEvent)
      resolve()
    }

    element.addEventListener(eventName, onEvent)
  })
}
