import type { Clip, ClipKind, MediaAsset, Track } from '@/types'
import { createId } from '@/utils/ids'

export function createClipFromMedia(
  asset: MediaAsset,
  track: Track,
  timelineStart: number,
  kind: ClipKind = track.type === 'audio' ? 'audio' : 'video',
): Clip {
  const duration = Math.max(0, asset.duration)

  return {
    id: createId(),
    kind,
    sourceId: asset.id,
    trackId: track.id,
    timelineStart: Math.max(0, timelineStart),
    sourceStart: 0,
    sourceEnd: duration,
    duration,
    speed: 1,
    positionX: 0,
    positionY: 0,
    scale: 1,
    rotation: 0,
    opacity: 1,
    volume: 1,
    crop: { top: 0, right: 0, bottom: 0, left: 0 },
    fitMode: 'fit',
    transitionIn: null,
    transitionOut: null,
  }
}

export function cloneClip(clip: Clip, patch: Partial<Clip> = {}): Clip {
  return {
    ...clip,
    ...patch,
    id: patch.id ?? createId(),
    crop: { ...(patch.crop ?? clip.crop) },
    transitionIn: patch.transitionIn === undefined ? clip.transitionIn : patch.transitionIn,
    transitionOut: patch.transitionOut === undefined ? clip.transitionOut : patch.transitionOut,
  }
}
