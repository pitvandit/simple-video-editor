export type TrackType = 'video' | 'audio'

export interface Track {
  id: string
  type: TrackType
  name: string
  order: number
  locked: boolean
  hidden: boolean
  muted: boolean
  height: number
}

export type ClipKind = 'video' | 'audio' | 'image' | 'title'

export type FitMode = 'fit' | 'fill' | 'original'

export interface CropRect {
  top: number
  right: number
  bottom: number
  left: number
}

export type TransitionType =
  | 'cross-dissolve'
  | 'fade-in'
  | 'fade-out'
  | 'fade-to-black'
  | 'fade-from-black'
  | 'audio-crossfade'

export interface Transition {
  type: TransitionType
  duration: number
}

export interface Clip {
  id: string
  kind: ClipKind
  sourceId: string
  trackId: string
  timelineStart: number
  sourceStart: number
  sourceEnd: number
  duration: number
  speed: number
  positionX: number
  positionY: number
  scale: number
  rotation: number
  opacity: number
  volume: number
  crop: CropRect
  fitMode: FitMode
  transitionIn: Transition | null
  transitionOut: Transition | null
}
