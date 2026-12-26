export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | '4:3' | 'custom'

export type ResolutionPresetId =
  | '3840x2160'
  | '2560x1440'
  | '1920x1080'
  | '1280x720'
  | '854x480'
  | 'custom'

export type ProjectFps = 24 | 25 | 30 | 50 | 60

export interface ProjectSettings {
  width: number
  height: number
  fps: ProjectFps
  aspectRatio: AspectRatioPreset
  backgroundColor: string
}

export type ExportFormat = 'mp4' | 'webm'
export type ExportQuality = 'low' | 'medium' | 'high' | 'very-high'
export type ExportResolutionPreset =
  | 'original'
  | '4k'
  | '1440p'
  | '1080p'
  | '720p'
  | 'custom'

export interface ExportSettings {
  format: ExportFormat
  codec: string
  resolution: ExportResolutionPreset
  customWidth: number
  customHeight: number
  quality: ExportQuality
  crf: number
  bitrateKbps: number
  fps: ProjectFps
  audioBitrateKbps: number
  includeAudio: boolean
  fileName: string
}

export interface MediaFingerprint {
  name: string
  sizeBytes: number
  lastModified: number
}

export interface MediaLocalRef {
  handleKey: string
  name: string
}

export type MediaRuntimeStatus = 'loading' | 'ready' | 'missing' | 'error'

export interface MediaAsset {
  id: string
  name: string
  mimeType: string
  sizeBytes: number
  duration: number
  width: number
  height: number
  fps: number | null
  codec: string | null
  hasAudio: boolean
  audioChannels: number | null
  fingerprint: MediaFingerprint
  localRef: MediaLocalRef | null
}

export interface MediaAssetRuntime extends MediaAsset {
  file: File | null
  handle: FileSystemFileHandle | null
  objectUrl: string | null
  status: MediaRuntimeStatus
}

export interface Project {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  settings: ProjectSettings
  media: MediaAsset[]
  tracks: import('./timeline').Track[]
  clips: import('./timeline').Clip[]
  exportSettings: ExportSettings
}

export interface ProjectDocument {
  version: 1
  project: Project
}
