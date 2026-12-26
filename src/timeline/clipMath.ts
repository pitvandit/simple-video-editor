import { clipSpeed } from '@/composition'
import type { Clip, MediaAsset, Track } from '@/types'
import { clamp } from '@/utils/math'

export const MIN_CLIP_SPEED = 0.25
export const MAX_CLIP_SPEED = 4

export function frameDuration(fps: number): number {
  return 1 / Math.max(1, fps)
}

export function clipEnd(clip: Pick<Clip, 'timelineStart' | 'duration'>): number {
  return clip.timelineStart + clip.duration
}

export function rangesOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && bStart < aEnd
}

export function snapTimeToFrame(time: number, fps: number): number {
  const frame = frameDuration(fps)
  return Math.max(0, Math.round(time / frame) * frame)
}

export function clipsOnTrack(clips: Clip[], trackId: string, ignoreIds?: Set<string>): Clip[] {
  return clips
    .filter((clip) => clip.trackId === trackId && !ignoreIds?.has(clip.id))
    .sort((a, b) => a.timelineStart - b.timelineStart)
}

export function hasTrackOverlap(
  clips: Clip[],
  candidate: Pick<Clip, 'id' | 'trackId' | 'timelineStart' | 'duration'>,
  ignoreIds: Set<string> = new Set([candidate.id]),
): boolean {
  return clipsOnTrack(clips, candidate.trackId, ignoreIds).some((clip) =>
    rangesOverlap(
      candidate.timelineStart,
      clipEnd(candidate),
      clip.timelineStart,
      clipEnd(clip),
    ),
  )
}

export function resolveNonOverlappingStart(
  clips: Clip[],
  trackId: string,
  start: number,
  duration: number,
  ignoreIds: Set<string> = new Set(),
): number {
  let nextStart = Math.max(0, start)
  const others = clipsOnTrack(clips, trackId, ignoreIds)
  let moved = true

  while (moved) {
    moved = false
    for (const clip of others) {
      if (rangesOverlap(nextStart, nextStart + duration, clip.timelineStart, clipEnd(clip))) {
        nextStart = clipEnd(clip)
        moved = true
      }
    }
  }

  return nextStart
}

export function nearestFreeStart(
  clips: Clip[],
  trackId: string,
  start: number,
  duration: number,
  ignoreIds: Set<string> = new Set(),
): number {
  const proposed = Math.max(0, start)
  const candidate = {
    id: '',
    trackId,
    timelineStart: proposed,
    duration,
  }
  if (!hasTrackOverlap(clips, candidate, ignoreIds)) {
    return proposed
  }

  const others = clipsOnTrack(clips, trackId, ignoreIds)
  const gaps: Array<{ start: number; end: number }> = []
  let cursor = 0
  for (const clip of others) {
    if (clip.timelineStart > cursor) {
      gaps.push({ start: cursor, end: clip.timelineStart })
    }
    cursor = Math.max(cursor, clipEnd(clip))
  }
  gaps.push({ start: cursor, end: Number.POSITIVE_INFINITY })

  let best = resolveNonOverlappingStart(clips, trackId, proposed, duration, ignoreIds)
  let bestDistance = Math.abs(best - proposed)

  for (const gap of gaps) {
    if (gap.end - gap.start + 1e-9 < duration) {
      continue
    }

    const maxStart = Number.isFinite(gap.end) ? gap.end - duration : proposed
    const clamped = clamp(proposed, gap.start, Math.max(gap.start, maxStart))
    const distance = Math.abs(clamped - proposed)
    if (distance < bestDistance) {
      best = clamped
      bestDistance = distance
    }
  }

  return best
}

export function clipsAreLinked(a: Clip, b: Clip): boolean {
  return (
    a.id !== b.id &&
    a.sourceId === b.sourceId &&
    Math.abs(a.timelineStart - b.timelineStart) < 1e-3 &&
    Math.abs(a.duration - b.duration) < 1e-3
  )
}

export function linkedClipIds(clips: Clip[], clipId: string): string[] {
  const clip = clips.find((item) => item.id === clipId)
  if (!clip) {
    return [clipId]
  }

  return clips.filter((item) => item.id === clip.id || clipsAreLinked(clip, item)).map((item) => item.id)
}

export function primaryEditableClip(clips: Clip[], selectedIds: string[]): Clip | null {
  const selected = clips.filter((clip) => selectedIds.includes(clip.id))
  if (selected.length === 1) {
    return selected[0] ?? null
  }

  const first = selected[0]
  if (!first) {
    return null
  }

  const linked = new Set(linkedClipIds(clips, first.id))
  if (selected.length !== linked.size || selected.some((clip) => !linked.has(clip.id))) {
    return null
  }

  return selected.find((clip) => clip.kind !== 'audio') ?? first
}

export function collectSnapPoints(
  clips: Clip[],
  playhead: number,
  ignoreIds: Set<string>,
): number[] {
  const points = new Set<number>([0, playhead])
  for (const clip of clips) {
    if (ignoreIds.has(clip.id)) {
      continue
    }
    points.add(clip.timelineStart)
    points.add(clipEnd(clip))
  }
  return [...points]
}

export function snapValue(value: number, points: number[], threshold: number): number {
  let best = value
  let bestDistance = threshold

  for (const point of points) {
    const distance = Math.abs(point - value)
    if (distance <= bestDistance) {
      best = point
      bestDistance = distance
    }
  }

  return best
}

export function sourceDuration(asset: MediaAsset | undefined, clip: Clip): number {
  if (asset && asset.duration > 0) {
    return asset.duration
  }
  return Math.max(clip.sourceEnd, clip.sourceStart + clip.duration * clipSpeed(clip))
}

export function clampClipSpeed(speed: number): number {
  return clamp(speed, MIN_CLIP_SPEED, MAX_CLIP_SPEED)
}

export function trimClipStart(
  clip: Clip,
  nextTimelineStart: number,
  mediaDuration: number,
  fps: number,
): Clip | null {
  const speed = clipSpeed(clip)
  const minDuration = frameDuration(fps)
  const maxStart = clipEnd(clip) - minDuration
  const minStart = Math.max(0, clip.timelineStart - clip.sourceStart / speed)
  const timelineStart = clamp(nextTimelineStart, minStart, maxStart)
  const delta = timelineStart - clip.timelineStart
  const sourceStart = clip.sourceStart + delta * speed
  const duration = clip.duration - delta

  if (duration < minDuration || sourceStart < 0 || sourceStart >= mediaDuration) {
    return null
  }

  return {
    ...clip,
    timelineStart,
    sourceStart,
    duration,
  }
}

export function trimClipEnd(
  clip: Clip,
  nextEnd: number,
  mediaDuration: number,
  fps: number,
): Clip | null {
  const speed = clipSpeed(clip)
  const minDuration = frameDuration(fps)
  const maxEnd = clip.timelineStart + (mediaDuration - clip.sourceStart) / speed
  const minEnd = clip.timelineStart + minDuration
  const end = clamp(nextEnd, minEnd, maxEnd)
  const duration = end - clip.timelineStart
  const sourceEnd = clip.sourceStart + duration * speed

  if (duration < minDuration || sourceEnd > mediaDuration + 1e-6) {
    return null
  }

  return {
    ...clip,
    sourceEnd,
    duration,
  }
}

export function splitClip(clip: Clip, time: number, fps: number): [Clip, Clip] | null {
  const minDuration = frameDuration(fps)
  const offset = time - clip.timelineStart
  if (offset < minDuration || clip.duration - offset < minDuration) {
    return null
  }

  const sourceOffset = offset * clipSpeed(clip)
  const left: Clip = {
    ...clip,
    sourceEnd: clip.sourceStart + sourceOffset,
    duration: offset,
    transitionOut: null,
  }

  const right: Clip = {
    ...clip,
    timelineStart: time,
    sourceStart: clip.sourceStart + sourceOffset,
    duration: clip.duration - offset,
    transitionIn: null,
  }

  return [left, right]
}

export function trackById(tracks: Track[], trackId: string): Track | undefined {
  return tracks.find((track) => track.id === trackId)
}

export function isTrackEditable(track: Track | undefined): boolean {
  return Boolean(track && !track.locked)
}
