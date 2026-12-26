import type {
  AspectRatioPreset,
  ExportSettings,
  ProjectFps,
  ProjectSettings,
  ResolutionPresetId,
  Track,
} from '@/types'
import { createId } from '@/utils/ids'

export const RESOLUTION_PRESETS: Record<
  Exclude<ResolutionPresetId, 'custom'>,
  { width: number; height: number; label: string }
> = {
  '3840x2160': { width: 3840, height: 2160, label: '3840 × 2160 (4K)' },
  '2560x1440': { width: 2560, height: 1440, label: '2560 × 1440' },
  '1920x1080': { width: 1920, height: 1080, label: '1920 × 1080' },
  '1280x720': { width: 1280, height: 720, label: '1280 × 720' },
  '854x480': { width: 854, height: 480, label: '854 × 480' },
}

export const FPS_OPTIONS: ProjectFps[] = [24, 25, 30, 50, 60]

export const ASPECT_OPTIONS: { id: AspectRatioPreset; label: string }[] = [
  { id: '16:9', label: '16:9' },
  { id: '9:16', label: '9:16' },
  { id: '1:1', label: '1:1' },
  { id: '4:3', label: '4:3' },
  { id: 'custom', label: 'Niestandardowe' },
]

export const DEFAULT_VIDEO_TRACK_HEIGHT = 64
export const DEFAULT_AUDIO_TRACK_HEIGHT = 48
export const MIN_TRACK_HEIGHT = 36
export const MAX_TRACK_HEIGHT = 140

export function createDefaultSettings(): ProjectSettings {
  return {
    width: 1920,
    height: 1080,
    fps: 30,
    aspectRatio: '16:9',
    backgroundColor: '#000000',
  }
}

export function createDefaultExportSettings(fps: ProjectFps, projectName: string): ExportSettings {
  return {
    format: 'mp4',
    codec: 'h264',
    resolution: 'original',
    customWidth: 1920,
    customHeight: 1080,
    quality: 'high',
    crf: 18,
    bitrateKbps: 12000,
    fps,
    audioBitrateKbps: 192,
    includeAudio: true,
    fileName: `${projectName}.mp4`,
  }
}

export function createDefaultTracks(): Track[] {
  return [
    {
      id: createId(),
      type: 'video',
      name: 'Wideo 2',
      order: 0,
      locked: false,
      hidden: false,
      muted: false,
      height: DEFAULT_VIDEO_TRACK_HEIGHT,
    },
    {
      id: createId(),
      type: 'video',
      name: 'Wideo 1',
      order: 1,
      locked: false,
      hidden: false,
      muted: false,
      height: DEFAULT_VIDEO_TRACK_HEIGHT,
    },
    {
      id: createId(),
      type: 'audio',
      name: 'Audio 1',
      order: 2,
      locked: false,
      hidden: false,
      muted: false,
      height: DEFAULT_AUDIO_TRACK_HEIGHT,
    },
  ]
}

export function detectResolutionPreset(width: number, height: number): ResolutionPresetId {
  const match = (Object.entries(RESOLUTION_PRESETS) as Array<
    [Exclude<ResolutionPresetId, 'custom'>, { width: number; height: number }]
  >).find(([, preset]) => preset.width === width && preset.height === height)

  return match?.[0] ?? 'custom'
}

export function applyAspectRatio(
  width: number,
  height: number,
  aspectRatio: AspectRatioPreset,
): { width: number; height: number } {
  if (aspectRatio === 'custom') {
    return { width, height }
  }

  const [rawW, rawH] = aspectRatio.split(':').map(Number)
  const nextHeight = Math.round((width * rawH) / rawW)
  return { width, height: nextHeight % 2 === 0 ? nextHeight : nextHeight + 1 }
}
