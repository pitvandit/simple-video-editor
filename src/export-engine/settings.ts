import type {
  ExportQuality,
  ExportResolutionPreset,
  ExportSettings,
  Project,
  ProjectSettings,
} from '@/types'
import { even } from '@/utils/math'

export const EXPORT_RESOLUTION_PRESETS: Record<
  Exclude<ExportResolutionPreset, 'original' | 'custom'>,
  { width: number; height: number; label: string }
> = {
  '4k': { width: 3840, height: 2160, label: '4K' },
  '1440p': { width: 2560, height: 1440, label: '1440p' },
  '1080p': { width: 1920, height: 1080, label: '1080p' },
  '720p': { width: 1280, height: 720, label: '720p' },
}

export const QUALITY_CRF: Record<ExportQuality, number> = {
  low: 28,
  medium: 23,
  high: 18,
  'very-high': 14,
}

export function resolveExportSize(
  settings: ExportSettings,
  project: ProjectSettings,
): { width: number; height: number } {
  if (settings.resolution === 'original') {
    return { width: even(project.width), height: even(project.height) }
  }

  if (settings.resolution === 'custom') {
    return { width: even(settings.customWidth), height: even(settings.customHeight) }
  }

  const preset = EXPORT_RESOLUTION_PRESETS[settings.resolution]
  return { width: preset.width, height: preset.height }
}

export function outputFileName(settings: ExportSettings): string {
  const base = settings.fileName.replace(/\.(mp4|webm)$/i, '').trim() || 'export'
  return `${base}.${settings.format}`
}

export function mimeForFormat(format: ExportSettings['format']): string {
  return format === 'webm' ? 'video/webm' : 'video/mp4'
}

export function projectHasAudio(project: Project): boolean {
  return project.clips.some((clip) => {
    const asset = project.media.find((item) => item.id === clip.sourceId)
    return Boolean(asset?.hasAudio)
  })
}

export function shouldExportAudio(project: Project): boolean {
  return project.exportSettings.includeAudio !== false && projectHasAudio(project)
}
