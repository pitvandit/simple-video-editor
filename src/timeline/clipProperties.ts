import { sourceSpan } from '@/composition'
import { useProjectStore } from '@/state'
import type { Clip } from '@/types'
import {
  clampClipSpeed,
  clipsOnTrack,
  frameDuration,
  hasTrackOverlap,
  linkedClipIds,
  MAX_CLIP_SPEED,
} from './clipMath'
import { commitTimelineChange } from './commands'

export function updateClipProperties(
  clipId: string,
  patch: Partial<Clip>,
  label = 'Zmień właściwości klipu',
): void {
  const project = useProjectStore.getState().project
  const clip = project.clips.find((item) => item.id === clipId)
  if (!clip) {
    return
  }

  if (patch.speed !== undefined) {
    applyClipSpeed(clipId, patch.speed)
    return
  }

  const nextClip: Clip = {
    ...clip,
    ...patch,
    crop: patch.crop ? { ...patch.crop } : { ...clip.crop },
    transitionIn:
      patch.transitionIn === undefined
        ? clip.transitionIn
        : patch.transitionIn
          ? { ...patch.transitionIn }
          : null,
    transitionOut:
      patch.transitionOut === undefined
        ? clip.transitionOut
        : patch.transitionOut
          ? { ...patch.transitionOut }
          : null,
  }

  commitTimelineChange(label, {
    tracks: project.tracks,
    clips: project.clips.map((item) => (item.id === clipId ? nextClip : item)),
  })
}

function applyClipSpeed(clipId: string, speed: number): void {
  const project = useProjectStore.getState().project
  const fps = project.settings.fps
  const minDuration = frameDuration(fps)
  const linkedIds = new Set(linkedClipIds(project.clips, clipId))
  const linked = project.clips.filter((clip) => linkedIds.has(clip.id))
  if (linked.length === 0) {
    return
  }

  let nextSpeed = clampClipSpeed(speed)
  for (const clip of linked) {
    const span = sourceSpan(clip)
    if (span <= 0) {
      continue
    }

    const nextOnTrack = clipsOnTrack(project.clips, clip.trackId, linkedIds).find(
      (item) => item.timelineStart >= clip.timelineStart,
    )
    if (!nextOnTrack) {
      continue
    }

    const maxDuration = nextOnTrack.timelineStart - clip.timelineStart
    if (maxDuration < minDuration) {
      return
    }

    nextSpeed = Math.max(nextSpeed, span / maxDuration)
  }

  if (nextSpeed > MAX_CLIP_SPEED + 1e-6) {
    return
  }

  nextSpeed = clampClipSpeed(nextSpeed)
  const nextClips = project.clips.map((clip) => {
    if (!linkedIds.has(clip.id)) {
      return clip
    }

    const duration = Math.max(minDuration, sourceSpan(clip) / nextSpeed)
    return {
      ...clip,
      speed: nextSpeed,
      duration,
    }
  })

  const blocked = nextClips.some(
    (clip) => linkedIds.has(clip.id) && hasTrackOverlap(nextClips, clip, linkedIds),
  )
  if (blocked) {
    return
  }

  commitTimelineChange('Zmień prędkość klipu', {
    tracks: project.tracks,
    clips: nextClips,
  })
}
