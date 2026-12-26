export interface EditorUiState {
  selectedClipIds: string[]
  playhead: number
  isPlaying: boolean
  timelineZoom: number
  timelineScroll: number
  previewScale: number
  leftPanelWidth: number
  rightPanelWidth: number
  timelineHeight: number
}
