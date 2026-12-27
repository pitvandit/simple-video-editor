import {
  DEFAULT_AUDIO_TRACK_HEIGHT,
  DEFAULT_VIDEO_TRACK_HEIGHT,
} from '@/project-manager'
import { useEditorStore, useProjectStore } from '@/state'
import type { Clip, MediaAsset, Track, TrackType } from '@/types'
import { createId } from '@/utils/ids'
import { cloneClip, createClipFromMedia } from './clipFactory'
import {
  clipEnd,
  frameDuration,
  hasTrackOverlap,
  isTrackEditable,
  linkedClipIds,
  nearestFreeStart,
  resolveNonOverlappingStart,
  snapTimeToFrame,
  splitClip,
  trackById,
  trimClipEnd,
  trimClipStart,
} from './clipMath'
import { commitTimelineChange, currentTimelineSnapshot } from './commands'

function projectState() {
  return useProjectStore.getState().project
}

function selectedIds(): string[] {
  return useEditorStore.getState().selectedClipIds
}

function mediaById(id: string): MediaAsset | undefined {
  return projectState().media.find((asset) => asset.id === id)
}

function nextTrackName(tracks: Track[], type: TrackType): string {
  const count = tracks.filter((track) => track.type === type).length + 1
  return type === 'video' ? `Video ${count}` : `Audio ${count}`
}

function normalizeOrders(tracks: Track[]): Track[] {
  return [...tracks]
    .sort((a, b) => a.order - b.order)
    .map((track, index) => ({ ...track, order: index }))
}

export function addMediaAssetToTrack(
  assetId: string,
  trackId: string,
  timelineStart: number,
): string[] {
  const project = projectState()
  const asset = project.media.find((item) => item.id === assetId)
  const track = trackById(project.tracks, trackId)
  const fps = project.settings.fps

  if (!asset || asset.duration <= 0 || !isTrackEditable(track) || !track) {
    return []
  }

  if (track.type === 'audio' && !asset.hasAudio) {
    return []
  }

  const start = snapTimeToFrame(Math.max(0, timelineStart), fps)
  const created: Clip[] = []
  const kind = track.type === 'audio' ? 'audio' : 'video'
  const videoOrAudio = createClipFromMedia(asset, track, start, kind)
  videoOrAudio.timelineStart = resolveNonOverlappingStart(
    project.clips,
    track.id,
    videoOrAudio.timelineStart,
    videoOrAudio.duration,
  )
  created.push(videoOrAudio)

  if (track.type === 'video' && asset.hasAudio) {
    const audioTrack = [...project.tracks]
      .sort((a, b) => a.order - b.order)
      .find((item) => item.type === 'audio' && !item.locked)

    if (audioTrack) {
      const audioClip = createClipFromMedia(
        asset,
        audioTrack,
        videoOrAudio.timelineStart,
        'audio',
      )
      audioClip.timelineStart = resolveNonOverlappingStart(
        [...project.clips, ...created],
        audioTrack.id,
        audioClip.timelineStart,
        audioClip.duration,
      )
      created.push(audioClip)
    }
  }

  commitTimelineChange(
    'Add clip',
    {
      tracks: project.tracks,
      clips: [...project.clips, ...created],
    },
    created.map((clip) => clip.id),
  )

  return created.map((clip) => clip.id)
}

export function moveClips(
  clipIds: string[],
  deltaTime: number,
  targetTrackId?: string,
  primaryClipId?: string,
): void {
  const project = projectState()
  const fps = project.settings.fps
  const moving = project.clips.filter((clip) => clipIds.includes(clip.id))
  if (moving.length === 0) {
    return
  }

  const primaryId = primaryClipId ?? (moving.length === 1 ? moving[0].id : undefined)
  const ignoreIds = new Set(clipIds)
  const nextClips = project.clips.map((clip) => ({ ...clip }))
  const orderedMoving = [...moving].sort((a, b) => {
    if (a.id === primaryId) return -1
    if (b.id === primaryId) return 1
    return a.timelineStart - b.timelineStart
  })

  let appliedDelta = deltaTime
  for (const clip of orderedMoving) {
    const currentTrack = trackById(project.tracks, clip.trackId)
    if (!isTrackEditable(currentTrack)) {
      continue
    }

    let trackId = clip.trackId
    if (targetTrackId && clip.id === primaryId) {
      const target = trackById(project.tracks, targetTrackId)
      if (target && target.type === currentTrack?.type && isTrackEditable(target)) {
        trackId = target.id
      }
    }

    const proposedStart = snapTimeToFrame(
      Math.max(0, clip.timelineStart + (clip.id === primaryId ? deltaTime : appliedDelta)),
      fps,
    )
    const nextClip = nextClips.find((item) => item.id === clip.id)
    if (!nextClip) {
      continue
    }

    nextClip.trackId = trackId
    nextClip.timelineStart = nearestFreeStart(
      nextClips,
      trackId,
      proposedStart,
      clip.duration,
      ignoreIds,
    )

    if (clip.id === primaryId) {
      appliedDelta = nextClip.timelineStart - clip.timelineStart
    }
  }

  const moved = nextClips.filter((clip) => clipIds.includes(clip.id))
  const blocked = moved.some((clip) => {
    const track = trackById(project.tracks, clip.trackId)
    return !isTrackEditable(track) || hasTrackOverlap(nextClips, clip, ignoreIds)
  })

  if (blocked) {
    return
  }

  commitTimelineChange('Move clip', { tracks: project.tracks, clips: nextClips }, clipIds)
}

export function trimClip(
  clipId: string,
  edge: 'start' | 'end',
  time: number,
): void {
  const project = projectState()
  const clip = project.clips.find((item) => item.id === clipId)
  const track = clip ? trackById(project.tracks, clip.trackId) : undefined
  if (!clip || !isTrackEditable(track)) {
    return
  }

  const fps = project.settings.fps
  const snapped = snapTimeToFrame(time, fps)
  const linkedIds = new Set(linkedClipIds(project.clips, clipId))
  const trimmedById = new Map<string, Clip>()

  for (const linkedId of linkedIds) {
    const linked = project.clips.find((item) => item.id === linkedId)
    const linkedTrack = linked ? trackById(project.tracks, linked.trackId) : undefined
    if (!linked || !isTrackEditable(linkedTrack)) {
      return
    }

    const asset = mediaById(linked.sourceId)
    const mediaDuration = asset?.duration || linked.sourceEnd
    const trimmed =
      edge === 'start'
        ? trimClipStart(linked, snapped, mediaDuration, fps)
        : trimClipEnd(linked, snapped, mediaDuration, fps)

    if (!trimmed) {
      return
    }

    trimmedById.set(linkedId, trimmed)
  }

  const nextClips = project.clips.map((item) => trimmedById.get(item.id) ?? item)
  const blocked = [...trimmedById.values()].some((trimmed) =>
    hasTrackOverlap(nextClips, trimmed, linkedIds),
  )
  if (blocked) {
    return
  }

  commitTimelineChange(edge === 'start' ? 'Trim start' : 'Trim end', {
    tracks: project.tracks,
    clips: nextClips,
  })
}

export function splitSelectedOrPlayhead(): void {
  const project = projectState()
  const playhead = useEditorStore.getState().playhead
  const fps = project.settings.fps
  const selected = new Set(selectedIds())
  const targets = project.clips.filter((clip) => {
    const track = trackById(project.tracks, clip.trackId)
    if (!isTrackEditable(track)) {
      return false
    }
    if (selected.size > 0 && !selected.has(clip.id)) {
      return false
    }
    return playhead > clip.timelineStart && playhead < clipEnd(clip)
  })

  if (targets.length === 0) {
    return
  }

  const nextClips: Clip[] = []
  const createdIds: string[] = []

  for (const clip of project.clips) {
    const target = targets.find((item) => item.id === clip.id)
    if (!target) {
      nextClips.push(clip)
      continue
    }

    const parts = splitClip(clip, snapTimeToFrame(playhead, fps), fps)
    if (!parts) {
      nextClips.push(clip)
      continue
    }

    const [left, rightBase] = parts
    const right = cloneClip(rightBase)
    nextClips.push(left, right)
    createdIds.push(left.id, right.id)
  }

  commitTimelineChange('Split clip', { tracks: project.tracks, clips: nextClips }, createdIds)
}

export function deleteSelectedClips(): void {
  const project = projectState()
  const selected = new Set(selectedIds())
  if (selected.size === 0) {
    return
  }

  const remaining = project.clips.filter((clip) => {
    if (!selected.has(clip.id)) {
      return true
    }
    return !isTrackEditable(trackById(project.tracks, clip.trackId))
  })

  commitTimelineChange('Delete clip', { tracks: project.tracks, clips: remaining }, [])
}

export function duplicateSelectedClips(): void {
  const project = projectState()
  const fps = project.settings.fps
  const selected = project.clips.filter((clip) => selectedIds().includes(clip.id))
  if (selected.length === 0) {
    return
  }

  const created: Clip[] = []
  for (const clip of selected) {
    const track = trackById(project.tracks, clip.trackId)
    if (!isTrackEditable(track)) {
      continue
    }

    const copy = cloneClip(clip, {
      timelineStart: resolveNonOverlappingStart(
        [...project.clips, ...created],
        clip.trackId,
        clipEnd(clip),
        clip.duration,
      ),
    })
    copy.timelineStart = snapTimeToFrame(copy.timelineStart, fps)
    created.push(copy)
  }

  if (created.length === 0) {
    return
  }

  commitTimelineChange(
    'Duplicate clip',
    { tracks: project.tracks, clips: [...project.clips, ...created] },
    created.map((clip) => clip.id),
  )
}

export function addTrack(type: TrackType): void {
  const snapshot = currentTimelineSnapshot()
  const track: Track = {
    id: createId(),
    type,
    name: nextTrackName(snapshot.tracks, type),
    order: 0,
    locked: false,
    hidden: false,
    muted: false,
    height: type === 'video' ? DEFAULT_VIDEO_TRACK_HEIGHT : DEFAULT_AUDIO_TRACK_HEIGHT,
  }

  const ordered = normalizeOrders(snapshot.tracks)
  const nextTracks =
    type === 'video'
      ? normalizeOrders([track, ...ordered])
      : normalizeOrders([...ordered, track])

  commitTimelineChange(type === 'video' ? 'Add video track' : 'Add audio track', {
    tracks: nextTracks,
    clips: snapshot.clips,
  })
}

export function removeTrack(trackId: string): void {
  const snapshot = currentTimelineSnapshot()
  const track = trackById(snapshot.tracks, trackId)
  if (!track) {
    return
  }

  const sameType = snapshot.tracks.filter((item) => item.type === track.type)
  if (sameType.length <= 1) {
    return
  }

  commitTimelineChange(
    'Remove track',
    {
      tracks: normalizeOrders(snapshot.tracks.filter((item) => item.id !== trackId)),
      clips: snapshot.clips.filter((clip) => clip.trackId !== trackId),
    },
    selectedIds().filter((id) => snapshot.clips.find((clip) => clip.id === id)?.trackId !== trackId),
  )
}

export function moveTrack(trackId: string, toIndex: number): void {
  const snapshot = currentTimelineSnapshot()
  const ordered = normalizeOrders(snapshot.tracks)
  const from = ordered.findIndex((track) => track.id === trackId)
  if (from < 0 || toIndex < 0 || toIndex >= ordered.length || from === toIndex) {
    return
  }

  const next = [...ordered]
  const [moved] = next.splice(from, 1)
  next.splice(toIndex, 0, moved)

  commitTimelineChange('Reorder tracks', {
    tracks: next.map((track, index) => ({ ...track, order: index })),
    clips: snapshot.clips,
  })
}

export function reorderTrack(trackId: string, direction: -1 | 1): void {
  const ordered = normalizeOrders(currentTimelineSnapshot().tracks)
  const index = ordered.findIndex((track) => track.id === trackId)
  moveTrack(trackId, index + direction)
}

export function nudgeSelectedClips(frames: number): void {
  const fps = projectState().settings.fps
  moveClips(selectedIds(), frames * frameDuration(fps))
}
