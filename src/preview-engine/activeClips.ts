import { clipContainsTime, sourceTimeAt, transitionFactors } from '@/composition'
import type { Clip, Project, Track } from '@/types'

export interface ActiveClip {
  clip: Clip
  track: Track
  sourceTime: number
  opacity: number
  volume: number
  fadeToBlack: number
}

function orderedTracks(tracks: Track[]): Track[] {
  return [...tracks].sort((a, b) => a.order - b.order)
}

export function timelineDuration(clips: Clip[]): number {
  return clips.reduce((max, clip) => Math.max(max, clip.timelineStart + clip.duration), 0)
}

export function collectActiveClips(project: Project, time: number): ActiveClip[] {
  const tracks = orderedTracks(project.tracks)
  const trackById = new Map(tracks.map((track) => [track.id, track]))

  return project.clips
    .filter((clip) => clipContainsTime(clip, time))
    .flatMap((clip) => {
      const track = trackById.get(clip.trackId)
      if (!track) {
        return []
      }

      const factors = transitionFactors(clip, time)
      return [
        {
          clip,
          track,
          sourceTime: sourceTimeAt(clip, time),
          opacity: factors.opacity,
          volume: factors.volume,
          fadeToBlack: factors.fadeToBlack,
        },
      ]
    })
}

export function visualLayers(active: ActiveClip[]): ActiveClip[] {
  return active
    .filter((item) => item.clip.kind !== 'audio' && item.track.type === 'video' && !item.track.hidden)
    .sort((a, b) => b.track.order - a.track.order)
}

export function audibleClips(active: ActiveClip[], allClips: Clip[]): ActiveClip[] {
  return active.filter((item) => {
    if (item.track.muted) {
      return false
    }

    if (item.clip.kind === 'audio' || item.track.type === 'audio') {
      return true
    }

    const hasCompanionAudio = allClips.some(
      (clip) =>
        clip.kind === 'audio' &&
        clip.sourceId === item.clip.sourceId &&
        clipContainsTime(clip, item.clip.timelineStart + 0.0001),
    )
    return !hasCompanionAudio
  })
}
