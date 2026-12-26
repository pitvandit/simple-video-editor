import { useEditorStore, useHistoryStore, useProjectStore } from '@/state'
import type { Clip, Track } from '@/types'
import { createId } from '@/utils/ids'

export interface TimelineSnapshot {
  clips: Clip[]
  tracks: Track[]
}

function cloneSnapshot(snapshot: TimelineSnapshot): TimelineSnapshot {
  return {
    clips: snapshot.clips.map((clip) => ({
      ...clip,
      crop: { ...clip.crop },
      transitionIn: clip.transitionIn ? { ...clip.transitionIn } : null,
      transitionOut: clip.transitionOut ? { ...clip.transitionOut } : null,
    })),
    tracks: snapshot.tracks.map((track) => ({ ...track })),
  }
}

export function currentTimelineSnapshot(): TimelineSnapshot {
  const { clips, tracks } = useProjectStore.getState().project
  return cloneSnapshot({ clips, tracks })
}

function applySnapshot(snapshot: TimelineSnapshot): void {
  useProjectStore.getState().replaceTimeline(cloneSnapshot(snapshot))
  const ids = new Set(snapshot.clips.map((clip) => clip.id))
  const selected = useEditorStore.getState().selectedClipIds.filter((id) => ids.has(id))
  useEditorStore.getState().setSelectedClipIds(selected)
}

export function commitTimelineChange(
  label: string,
  next: TimelineSnapshot,
  selectedClipIds?: string[],
): void {
  const before = currentTimelineSnapshot()
  const after = cloneSnapshot(next)

  const unchanged =
    JSON.stringify(before.clips) === JSON.stringify(after.clips) &&
    JSON.stringify(before.tracks) === JSON.stringify(after.tracks)

  if (unchanged) {
    if (selectedClipIds) {
      useEditorStore.getState().setSelectedClipIds(selectedClipIds)
    }
    return
  }

  useHistoryStore.getState().execute({
    id: createId(),
    label,
    execute: () => {
      applySnapshot(after)
      if (selectedClipIds) {
        useEditorStore.getState().setSelectedClipIds(selectedClipIds)
      }
    },
    undo: () => {
      applySnapshot(before)
    },
  })
}
