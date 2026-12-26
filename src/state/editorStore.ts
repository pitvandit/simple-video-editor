import { create } from 'zustand'
import { clamp } from '@/utils/math'

export const MIN_TIMELINE_ZOOM = 24
export const MAX_TIMELINE_ZOOM = 320
export const DEFAULT_TIMELINE_ZOOM = 80

interface EditorState {
  selectedClipIds: string[]
  playhead: number
  isPlaying: boolean
  timelineZoom: number
  timelineScroll: number
  previewScale: number
  leftPanelWidth: number
  rightPanelWidth: number
  timelineHeight: number
  exporting: boolean
  setSelectedClipIds: (ids: string[]) => void
  setPlayhead: (time: number) => void
  setIsPlaying: (playing: boolean) => void
  setTimelineZoom: (zoom: number) => void
  setTimelineScroll: (scroll: number) => void
  setPreviewScale: (scale: number) => void
  setLeftPanelWidth: (width: number) => void
  setRightPanelWidth: (width: number) => void
  setTimelineHeight: (height: number) => void
  setExporting: (exporting: boolean) => void
  resetUi: () => void
}

const initialUi = {
  selectedClipIds: [] as string[],
  playhead: 0,
  isPlaying: false,
  timelineZoom: DEFAULT_TIMELINE_ZOOM,
  timelineScroll: 0,
  previewScale: 1,
  leftPanelWidth: 260,
  rightPanelWidth: 280,
  timelineHeight: 260,
  exporting: false,
}

export const useEditorStore = create<EditorState>((set) => ({
  ...initialUi,
  setSelectedClipIds: (ids) => set({ selectedClipIds: ids }),
  setPlayhead: (time) => set({ playhead: Math.max(0, time) }),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setTimelineZoom: (zoom) =>
    set({ timelineZoom: clamp(zoom, MIN_TIMELINE_ZOOM, MAX_TIMELINE_ZOOM) }),
  setTimelineScroll: (scroll) => set({ timelineScroll: Math.max(0, scroll) }),
  setPreviewScale: (scale) => set({ previewScale: clamp(scale, 0.1, 4) }),
  setLeftPanelWidth: (width) => set({ leftPanelWidth: clamp(width, 200, 420) }),
  setRightPanelWidth: (width) => set({ rightPanelWidth: clamp(width, 220, 440) }),
  setTimelineHeight: (height) => set({ timelineHeight: clamp(height, 180, 480) }),
  setExporting: (exporting) => set({ exporting }),
  resetUi: () => set({ ...initialUi }),
}))
