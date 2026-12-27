import type {
  Clip,
  ExportSettings,
  MediaAsset,
  Project,
  ProjectDocument,
  ProjectSettings,
  Track,
} from '@/types'

export function serializeProject(project: Project): ProjectDocument {
  return {
    version: 1,
    project: cloneProject(project),
  }
}

export function serializeProjectJson(project: Project): string {
  return `${JSON.stringify(serializeProject(project), null, 2)}\n`
}

export function parseProjectJson(text: string): Project {
  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch {
    throw new Error('The project file is not valid JSON.')
  }

  if (!isRecord(parsed)) {
    throw new Error('The project file has an invalid structure.')
  }

  const document = parsed.version === 1 && isRecord(parsed.project) ? parsed.project : parsed
  if (!isRecord(document) || typeof document.id !== 'string' || typeof document.name !== 'string') {
    throw new Error('The file does not look like a LocalCut project.')
  }

  return normalizeProject(document)
}

function cloneProject(project: Project): Project {
  return {
    ...project,
    settings: { ...project.settings },
    exportSettings: { ...project.exportSettings },
    media: project.media.map((asset) => ({
      ...asset,
      fingerprint: { ...asset.fingerprint },
      localRef: asset.localRef ? { ...asset.localRef } : null,
    })),
    tracks: project.tracks.map((track) => ({ ...track })),
    clips: project.clips.map((clip) => ({
      ...clip,
      speed: clip.speed > 0 ? clip.speed : 1,
      crop: { ...clip.crop },
      transitionIn: clip.transitionIn ? { ...clip.transitionIn } : null,
      transitionOut: clip.transitionOut ? { ...clip.transitionOut } : null,
    })),
  }
}

function normalizeProject(raw: Record<string, unknown>): Project {
  const settings = normalizeSettings(raw.settings)
  const media = Array.isArray(raw.media) ? raw.media.flatMap(normalizeAsset) : []
  const tracks = Array.isArray(raw.tracks) ? raw.tracks.flatMap(normalizeTrack) : []
  const clips = Array.isArray(raw.clips) ? raw.clips.flatMap(normalizeClip) : []

  if (tracks.length === 0) {
    throw new Error('The project has no timeline tracks.')
  }

  return {
    id: String(raw.id),
    name: String(raw.name).trim() || 'Local project',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    settings,
    media,
    tracks,
    clips,
    exportSettings: normalizeExportSettings(raw.exportSettings, settings, String(raw.name)),
  }
}

function normalizeSettings(value: unknown): ProjectSettings {
  const raw = isRecord(value) ? value : {}
  const fps = raw.fps === 24 || raw.fps === 25 || raw.fps === 30 || raw.fps === 50 || raw.fps === 60
    ? raw.fps
    : 30

  return {
    width: positiveNumber(raw.width, 1920),
    height: positiveNumber(raw.height, 1080),
    fps,
    aspectRatio:
      raw.aspectRatio === '16:9' ||
      raw.aspectRatio === '9:16' ||
      raw.aspectRatio === '1:1' ||
      raw.aspectRatio === '4:3' ||
      raw.aspectRatio === 'custom'
        ? raw.aspectRatio
        : '16:9',
    backgroundColor: typeof raw.backgroundColor === 'string' ? raw.backgroundColor : '#000000',
  }
}

function normalizeExportSettings(
  value: unknown,
  settings: ProjectSettings,
  projectName: string,
): ExportSettings {
  const raw = isRecord(value) ? value : {}
  const format = raw.format === 'webm' ? 'webm' : 'mp4'

  return {
    format,
    codec: typeof raw.codec === 'string' ? raw.codec : format === 'webm' ? 'vp9' : 'h264',
    resolution:
      raw.resolution === 'original' ||
      raw.resolution === '4k' ||
      raw.resolution === '1440p' ||
      raw.resolution === '1080p' ||
      raw.resolution === '720p' ||
      raw.resolution === 'custom'
        ? raw.resolution
        : 'original',
    customWidth: positiveNumber(raw.customWidth, settings.width),
    customHeight: positiveNumber(raw.customHeight, settings.height),
    quality:
      raw.quality === 'low' ||
      raw.quality === 'medium' ||
      raw.quality === 'high' ||
      raw.quality === 'very-high'
        ? raw.quality
        : 'high',
    crf: positiveNumber(raw.crf, 23),
    bitrateKbps: positiveNumber(raw.bitrateKbps, 8000),
    fps:
      raw.fps === 24 || raw.fps === 25 || raw.fps === 30 || raw.fps === 50 || raw.fps === 60
        ? raw.fps
        : settings.fps,
    audioBitrateKbps: positiveNumber(raw.audioBitrateKbps, 192),
    includeAudio: raw.includeAudio !== false,
    fileName:
      typeof raw.fileName === 'string' && raw.fileName.trim()
        ? raw.fileName
        : `${projectName}.${format}`,
  }
}

function normalizeAsset(value: unknown): MediaAsset[] {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') {
    return []
  }

  const fingerprint = isRecord(value.fingerprint) ? value.fingerprint : {}
  return [
    {
      id: value.id,
      name: value.name,
      mimeType: typeof value.mimeType === 'string' ? value.mimeType : 'application/octet-stream',
      sizeBytes: nonNegativeNumber(value.sizeBytes, 0),
      duration: nonNegativeNumber(value.duration, 0),
      width: nonNegativeNumber(value.width, 0),
      height: nonNegativeNumber(value.height, 0),
      fps: typeof value.fps === 'number' ? value.fps : null,
      codec: typeof value.codec === 'string' ? value.codec : null,
      hasAudio: Boolean(value.hasAudio),
      audioChannels: typeof value.audioChannels === 'number' ? value.audioChannels : null,
      fingerprint: {
        name: typeof fingerprint.name === 'string' ? fingerprint.name : value.name,
        sizeBytes: nonNegativeNumber(fingerprint.sizeBytes, nonNegativeNumber(value.sizeBytes, 0)),
        lastModified: nonNegativeNumber(fingerprint.lastModified, 0),
      },
      localRef: normalizeLocalRef(value.localRef, value.name),
    },
  ]
}

function normalizeLocalRef(value: unknown, fallbackName: string): MediaAsset['localRef'] {
  if (!isRecord(value) || typeof value.handleKey !== 'string' || !value.handleKey.trim()) {
    return null
  }

  return {
    handleKey: value.handleKey,
    name: typeof value.name === 'string' && value.name.trim() ? value.name : fallbackName,
  }
}

function normalizeTrack(value: unknown): Track[] {
  if (!isRecord(value) || typeof value.id !== 'string') {
    return []
  }

  return [
    {
      id: value.id,
      type: value.type === 'audio' ? 'audio' : 'video',
      name: typeof value.name === 'string' ? value.name : 'Track',
      order: typeof value.order === 'number' ? value.order : 0,
      locked: Boolean(value.locked),
      hidden: Boolean(value.hidden),
      muted: Boolean(value.muted),
      height: positiveNumber(value.height, value.type === 'audio' ? 56 : 72),
    },
  ]
}

function normalizeClip(value: unknown): Clip[] {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.sourceId !== 'string' ||
    typeof value.trackId !== 'string'
  ) {
    return []
  }

  const crop = isRecord(value.crop) ? value.crop : {}
  return [
    {
      id: value.id,
      kind:
        value.kind === 'audio' || value.kind === 'image' || value.kind === 'title'
          ? value.kind
          : 'video',
      sourceId: value.sourceId,
      trackId: value.trackId,
      timelineStart: nonNegativeNumber(value.timelineStart, 0),
      sourceStart: nonNegativeNumber(value.sourceStart, 0),
      sourceEnd: nonNegativeNumber(value.sourceEnd, 0),
      duration: nonNegativeNumber(value.duration, 0),
      speed: typeof value.speed === 'number' && value.speed > 0 ? value.speed : 1,
      positionX: finiteNumber(value.positionX, 0),
      positionY: finiteNumber(value.positionY, 0),
      scale: positiveNumber(value.scale, 1),
      rotation: finiteNumber(value.rotation, 0),
      opacity: clamp01(value.opacity, 1),
      volume: clamp01(value.volume, 1),
      crop: {
        top: nonNegativeNumber(crop.top, 0),
        right: nonNegativeNumber(crop.right, 0),
        bottom: nonNegativeNumber(crop.bottom, 0),
        left: nonNegativeNumber(crop.left, 0),
      },
      fitMode: value.fitMode === 'fill' || value.fitMode === 'original' ? value.fitMode : 'fit',
      transitionIn: normalizeTransition(value.transitionIn),
      transitionOut: normalizeTransition(value.transitionOut),
    },
  ]
}

function normalizeTransition(value: unknown): Clip['transitionIn'] {
  if (!isRecord(value) || typeof value.type !== 'string') {
    return null
  }

  const type = value.type
  if (
    type !== 'cross-dissolve' &&
    type !== 'fade-in' &&
    type !== 'fade-out' &&
    type !== 'fade-to-black' &&
    type !== 'fade-from-black' &&
    type !== 'audio-crossfade'
  ) {
    return null
  }

  return {
    type,
    duration: positiveNumber(value.duration, 0.5),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function nonNegativeNumber(value: unknown, fallback: number): number {
  const next = finiteNumber(value, fallback)
  return next >= 0 ? next : fallback
}

function positiveNumber(value: unknown, fallback: number): number {
  const next = finiteNumber(value, fallback)
  return next > 0 ? next : fallback
}

function clamp01(value: unknown, fallback: number): number {
  const next = finiteNumber(value, fallback)
  return Math.min(1, Math.max(0, next))
}
