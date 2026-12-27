import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type UIEvent,
} from 'react'
import { Button } from '@/components/Button/Button'
import { Panel } from '@/components/Panel/Panel'
import { importVideoFiles, pickedFilesFromDrop } from '@/media-import'
import { MAX_TRACK_HEIGHT, MIN_TRACK_HEIGHT } from '@/project-manager'
import {
  MAX_TIMELINE_ZOOM,
  MIN_TIMELINE_ZOOM,
  useEditorStore,
  useProjectStore,
} from '@/state'
import type { Clip, Track } from '@/types'
import { clamp } from '@/utils/math'
import { secondsToTimecode } from '@/utils/time'
import {
  clipEnd,
  collectSnapPoints,
  linkedClipIds,
  nearestFreeStart,
  snapTimeToFrame,
  snapValue,
} from './clipMath'
import { MEDIA_DRAG_TYPE, SNAP_PIXELS, TRACK_DRAG_TYPE, TRIM_HANDLE_PX } from './constants'
import {
  addMediaAssetToTrack,
  addTrack,
  deleteSelectedClips,
  duplicateSelectedClips,
  moveClips,
  moveTrack,
  removeTrack,
  reorderTrack,
  splitSelectedOrPlayhead,
  trimClip,
} from './operations'
import styles from './TimelinePanel.module.scss'

const DEFAULT_DURATION = 60

function transitionMarkWidth(effectDuration: number, clipDuration: number, zoom: number): number {
  return Math.max(0, Math.min(effectDuration, clipDuration) * zoom)
}

type DragState =
  | {
      type: 'move'
      clipId: string
      originX: number
      originStart: number
      previewDelta: number
      previewTrackId: string
    }
  | {
      type: 'trim'
      clipId: string
      edge: 'start' | 'end'
      previewTime: number
    }
  | {
      type: 'marquee'
      startX: number
      startY: number
      currentX: number
      currentY: number
    }

export function TimelinePanel() {
  const tracks = useProjectStore((state) => state.project.tracks)
  const clips = useProjectStore((state) => state.project.clips)
  const media = useProjectStore((state) => state.project.media)
  const fps = useProjectStore((state) => state.project.settings.fps)
  const updateTrack = useProjectStore((state) => state.updateTrack)
  const playhead = useEditorStore((state) => state.playhead)
  const zoom = useEditorStore((state) => state.timelineZoom)
  const selectedClipIds = useEditorStore((state) => state.selectedClipIds)
  const setTimelineZoom = useEditorStore((state) => state.setTimelineZoom)
  const setTimelineScroll = useEditorStore((state) => state.setTimelineScroll)
  const setPlayhead = useEditorStore((state) => state.setPlayhead)
  const setSelectedClipIds = useEditorStore((state) => state.setSelectedClipIds)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const headersRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const [dropHint, setDropHint] = useState<{ trackId: string; time: number } | null>(null)
  const [draggingTrackId, setDraggingTrackId] = useState<string | null>(null)
  const [trackDropId, setTrackDropId] = useState<string | null>(null)

  const duration = useMemo(() => {
    const clipEndTime = clips.reduce(
      (max, clip) => Math.max(max, clip.timelineStart + clip.duration),
      0,
    )
    return Math.max(DEFAULT_DURATION, clipEndTime + 5)
  }, [clips])

  const contentWidth = duration * zoom
  const orderedTracks = useMemo(
    () => [...tracks].sort((a, b) => a.order - b.order),
    [tracks],
  )
  const mediaNames = useMemo(
    () => Object.fromEntries(media.map((asset) => [asset.id, asset.name])),
    [media],
  )
  const selected = useMemo(() => new Set(selectedClipIds), [selectedClipIds])

  const ticks = useMemo(() => {
    const step = zoom >= 120 ? 1 : zoom >= 60 ? 2 : zoom >= 36 ? 5 : 10
    const values: number[] = []
    for (let time = 0; time <= duration; time += step) {
      values.push(time)
    }
    return values
  }, [duration, zoom])

  const timeFromClientX = (clientX: number) => {
    const scroller = scrollerRef.current
    if (!scroller) {
      return 0
    }

    const rect = scroller.getBoundingClientRect()
    const x = clientX - rect.left + scroller.scrollLeft
    return clamp(x / zoom, 0, duration)
  }

  const trackFromClientY = (clientY: number): Track | null => {
    const scroller = scrollerRef.current
    if (!scroller) {
      return null
    }

    const rect = scroller.getBoundingClientRect()
    let y = clientY - rect.top + scroller.scrollTop - 28
    for (const track of orderedTracks) {
      if (y >= 0 && y < track.height) {
        return track
      }
      y -= track.height
    }
    return null
  }

  const snapTime = (time: number, ignoreIds: string[]) => {
    const framed = snapTimeToFrame(time, fps)
    return snapValue(
      framed,
      collectSnapPoints(clips, playhead, new Set(ignoreIds)),
      SNAP_PIXELS / zoom,
    )
  }

  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    setTimelineScroll(event.currentTarget.scrollLeft)
    if (headersRef.current) {
      headersRef.current.scrollTop = event.currentTarget.scrollTop
    }
  }

  const seekFromPointer = (clientX: number) => {
    setPlayhead(timeFromClientX(clientX))
  }

  const selectClip = (clipId: string, additive: boolean) => {
    if (!additive) {
      setSelectedClipIds([clipId])
      return
    }

    setSelectedClipIds(
      selected.has(clipId)
        ? selectedClipIds.filter((id) => id !== clipId)
        : [...selectedClipIds, clipId],
    )
  }

  const onLanePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return
    }

    const target = event.target as HTMLElement
    if (target.closest('[data-clip-id]')) {
      return
    }

    seekFromPointer(event.clientX)
    if (!event.shiftKey && !event.metaKey && !event.ctrlKey) {
      setSelectedClipIds([])
    }

    const scroller = scrollerRef.current
    if (!scroller) {
      return
    }

    const rect = scroller.getBoundingClientRect()
    const nextDrag: DragState = {
      type: 'marquee',
      startX: event.clientX - rect.left + scroller.scrollLeft,
      startY: event.clientY - rect.top + scroller.scrollTop,
      currentX: event.clientX - rect.left + scroller.scrollLeft,
      currentY: event.clientY - rect.top + scroller.scrollTop,
    }
    dragRef.current = nextDrag
    setDrag(nextDrag)
  }

  const onClipPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    clip: Clip,
    edge: 'start' | 'end' | 'body',
  ) => {
    if (event.button !== 0) {
      return
    }

    event.stopPropagation()
    const additive = event.shiftKey || event.metaKey || event.ctrlKey
    if (additive) {
      selectClip(clip.id, true)
    } else {
      const linked = linkedClipIds(clips, clip.id)
      const alreadySelected =
        linked.every((id) => selected.has(id)) && selectedClipIds.length === linked.length
      if (!alreadySelected) {
        setSelectedClipIds(linked)
      }
    }

    const track = tracks.find((item) => item.id === clip.trackId)
    if (track?.locked) {
      return
    }

    const nextDrag: DragState =
      edge === 'body'
        ? {
            type: 'move',
            clipId: clip.id,
            originX: event.clientX,
            originStart: clip.timelineStart,
            previewDelta: 0,
            previewTrackId: clip.trackId,
          }
        : {
            type: 'trim',
            clipId: clip.id,
            edge,
            previewTime: edge === 'start' ? clip.timelineStart : clipEnd(clip),
          }
    dragRef.current = nextDrag
    setDrag(nextDrag)
  }

  const onPointerMove = (event: PointerEvent) => {
    const current = dragRef.current
    if (!current) {
      return
    }

    if (current.type === 'move') {
      const rawDelta = (event.clientX - current.originX) / zoom
      const nextStart = snapTime(current.originStart + rawDelta, selectedClipIds)
      const hoverTrack = trackFromClientY(event.clientY)
      const nextDrag: DragState = {
        ...current,
        previewDelta: nextStart - current.originStart,
        previewTrackId: hoverTrack?.id ?? current.previewTrackId,
      }
      dragRef.current = nextDrag
      setDrag(nextDrag)
      return
    }

    if (current.type === 'trim') {
      const nextDrag: DragState = {
        ...current,
        previewTime: snapTime(timeFromClientX(event.clientX), [current.clipId]),
      }
      dragRef.current = nextDrag
      setDrag(nextDrag)
      return
    }

    const scroller = scrollerRef.current
    if (!scroller) {
      return
    }

    const rect = scroller.getBoundingClientRect()
    const nextDrag: DragState = {
      ...current,
      currentX: event.clientX - rect.left + scroller.scrollLeft,
      currentY: event.clientY - rect.top + scroller.scrollTop,
    }
    dragRef.current = nextDrag
    setDrag(nextDrag)
  }

  const onPointerUp = () => {
    const current = dragRef.current
    if (!current) {
      return
    }

    if (current.type === 'move') {
      const movingIds = selected.has(current.clipId)
        ? selectedClipIds
        : linkedClipIds(clips, current.clipId)
      moveClips(movingIds, current.previewDelta, current.previewTrackId, current.clipId)
    } else if (current.type === 'trim') {
      trimClip(current.clipId, current.edge, current.previewTime)
    } else {
      const left = Math.min(current.startX, current.currentX)
      const right = Math.max(current.startX, current.currentX)
      const top = Math.min(current.startY, current.currentY)
      const bottom = Math.max(current.startY, current.currentY)
      if (right - left > 4 || bottom - top > 4) {
        const hits = clips.filter((clip) => {
          const trackIndex = orderedTracks.findIndex((track) => track.id === clip.trackId)
          if (trackIndex < 0) {
            return false
          }
          const trackTop =
            28 + orderedTracks.slice(0, trackIndex).reduce((sum, track) => sum + track.height, 0)
          const trackBottom = trackTop + orderedTracks[trackIndex].height
          const clipLeft = clip.timelineStart * zoom
          const clipRight = clipEnd(clip) * zoom
          return clipLeft < right && clipRight > left && trackTop < bottom && trackBottom > top
        })
        setSelectedClipIds(hits.map((clip) => clip.id))
      }
    }

    dragRef.current = null
    setDrag(null)
  }

  useEffect(() => {
    const handleMove = (event: PointerEvent) => onPointerMove(event)
    const handleUp = () => onPointerUp()
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleUp)
    }
  })

  const isTrackDrag = (event: DragEvent<HTMLElement>) =>
    event.dataTransfer.types.includes(TRACK_DRAG_TYPE)

  const onTrackDragStart = (event: DragEvent<HTMLElement>, trackId: string) => {
    event.dataTransfer.setData(TRACK_DRAG_TYPE, trackId)
    event.dataTransfer.effectAllowed = 'move'
    setDraggingTrackId(trackId)
  }

  const onTrackDragOver = (event: DragEvent<HTMLElement>, trackId: string) => {
    if (!isTrackDrag(event)) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'move'
    setTrackDropId(trackId)
  }

  const onTrackDrop = (event: DragEvent<HTMLElement>, trackId: string) => {
    if (!isTrackDrag(event)) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    const draggedId = event.dataTransfer.getData(TRACK_DRAG_TYPE)
    const toIndex = orderedTracks.findIndex((track) => track.id === trackId)
    setDraggingTrackId(null)
    setTrackDropId(null)
    if (draggedId) {
      moveTrack(draggedId, toIndex)
    }
  }

  const onTrackDragEnd = () => {
    setDraggingTrackId(null)
    setTrackDropId(null)
  }

  const onDragOverLane = (event: DragEvent<HTMLDivElement>, track: Track) => {
    if (isTrackDrag(event)) {
      onTrackDragOver(event, track.id)
      setDropHint(null)
      return
    }

    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDropHint({
      trackId: track.id,
      time: snapTime(timeFromClientX(event.clientX), []),
    })
  }

  const onDropLane = (event: DragEvent<HTMLDivElement>, track: Track) => {
    if (isTrackDrag(event)) {
      onTrackDrop(event, track.id)
      setDropHint(null)
      return
    }

    event.preventDefault()
    setDropHint(null)
    const time = snapTime(timeFromClientX(event.clientX), [])
    const mediaId =
      event.dataTransfer.getData(MEDIA_DRAG_TYPE) || event.dataTransfer.getData('text/plain')

    if (mediaId) {
      addMediaAssetToTrack(mediaId, track.id, time)
      return
    }

    const pickedPromise = pickedFilesFromDrop(event.dataTransfer)
    void (async () => {
      const picked = await pickedPromise
      if (picked.length === 0) {
        return
      }

      const before = new Set(useProjectStore.getState().project.media.map((asset) => asset.id))
      await importVideoFiles(picked)
      const imported = useProjectStore
        .getState()
        .project.media.filter((asset) => !before.has(asset.id) && asset.duration > 0)

      let cursor = time
      for (const asset of imported) {
        addMediaAssetToTrack(asset.id, track.id, cursor)
        cursor += asset.duration
      }
    })()
  }

  const previewClip = (clip: Clip): Clip => {
    if (!drag) {
      return clip
    }

    if (drag.type === 'move' && (clip.id === drag.clipId || selected.has(clip.id))) {
      const movingIds = selected.has(drag.clipId)
        ? selectedClipIds
        : linkedClipIds(clips, drag.clipId)
      const primary = clips.find((item) => item.id === drag.clipId) ?? clip
      const primaryTrack = tracks.find((item) => item.id === primary.trackId)
      const hoverTrack = tracks.find((item) => item.id === drag.previewTrackId)
      const primaryTrackId =
        hoverTrack &&
        primaryTrack &&
        hoverTrack.type === primaryTrack.type &&
        !hoverTrack.locked
          ? hoverTrack.id
          : primary.trackId
      const primaryStart = nearestFreeStart(
        clips,
        primaryTrackId,
        Math.max(0, primary.timelineStart + drag.previewDelta),
        primary.duration,
        new Set(movingIds),
      )
      const appliedDelta = primaryStart - primary.timelineStart
      const nextTrackId = clip.id === drag.clipId ? primaryTrackId : clip.trackId
      const proposedStart =
        clip.id === drag.clipId
          ? primaryStart
          : Math.max(0, clip.timelineStart + appliedDelta)
      return {
        ...clip,
        trackId: nextTrackId,
        timelineStart:
          clip.id === drag.clipId
            ? primaryStart
            : nearestFreeStart(
                clips,
                nextTrackId,
                proposedStart,
                clip.duration,
                new Set(movingIds),
              ),
      }
    }

    if (drag.type === 'trim' && linkedClipIds(clips, drag.clipId).includes(clip.id)) {
      if (drag.edge === 'start') {
        const nextStart = clamp(drag.previewTime, 0, clipEnd(clip) - 1 / fps)
        const delta = nextStart - clip.timelineStart
        return {
          ...clip,
          timelineStart: nextStart,
          duration: clip.duration - delta,
        }
      }

      const nextEnd = Math.max(clip.timelineStart + 1 / fps, drag.previewTime)
      return {
        ...clip,
        duration: nextEnd - clip.timelineStart,
      }
    }

    return clip
  }

  return (
    <Panel
      title="Timeline"
      actions={
        <div className={styles.toolbar}>
          <Button onClick={() => splitSelectedOrPlayhead()}>Split</Button>
          <Button onClick={() => duplicateSelectedClips()} disabled={selectedClipIds.length === 0}>
            Duplicate
          </Button>
          <Button onClick={() => deleteSelectedClips()} disabled={selectedClipIds.length === 0}>
            Delete
          </Button>
          <Button onClick={() => addTrack('video')}>+ Video</Button>
          <Button onClick={() => addTrack('audio')}>+ Audio</Button>
          <Button onClick={() => setTimelineZoom(zoom - 12)} disabled={zoom <= MIN_TIMELINE_ZOOM}>
            −
          </Button>
          <input
            type="range"
            min={MIN_TIMELINE_ZOOM}
            max={MAX_TIMELINE_ZOOM}
            value={zoom}
            aria-label="Zoom timeline"
            onChange={(event) => setTimelineZoom(Number(event.target.value))}
          />
          <Button onClick={() => setTimelineZoom(zoom + 12)} disabled={zoom >= MAX_TIMELINE_ZOOM}>
            +
          </Button>
        </div>
      }
    >
      <div className={styles.timeline}>
        <div className={styles.headers} ref={headersRef}>
          <div className={styles.rulerHeader}>Tracks</div>
          {orderedTracks.map((track, index) => (
            <TrackHeader
              key={track.id}
              track={track}
              index={index}
              trackCount={orderedTracks.length}
              canRemove={tracks.filter((item) => item.type === track.type).length > 1}
              dragging={draggingTrackId === track.id}
              dropTarget={trackDropId === track.id && draggingTrackId !== track.id}
              onChange={updateTrack}
              onDragStart={onTrackDragStart}
              onDragOver={onTrackDragOver}
              onDrop={onTrackDrop}
              onDragEnd={onTrackDragEnd}
            />
          ))}
        </div>

        <div
          className={styles.scroller}
          ref={scrollerRef}
          onScroll={onScroll}
        >
          <div className={styles.canvas} style={{ width: contentWidth }}>
            <div
              className={styles.ruler}
              onPointerDown={(event) => seekFromPointer(event.clientX)}
            >
              {ticks.map((time) => (
                <span key={time} className={styles.tick} style={{ left: time * zoom }}>
                  {secondsToTimecode(time, fps).slice(3)}
                </span>
              ))}
            </div>

            {orderedTracks.map((track) => (
              <div
                key={track.id}
                className={[
                  styles.lane,
                  track.type === 'audio' ? styles.audio : styles.video,
                  track.hidden ? styles.hidden : '',
                  track.locked ? styles.locked : '',
                  dropHint?.trackId === track.id ? styles.dropTarget : '',
                  trackDropId === track.id && draggingTrackId !== track.id ? styles.trackDrop : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{ height: track.height }}
                onPointerDown={onLanePointerDown}
                onDragOver={(event) => onDragOverLane(event, track)}
                onDragLeave={() => setDropHint(null)}
                onDrop={(event) => void onDropLane(event, track)}
              >
                {clips
                  .filter((clip) => previewClip(clip).trackId === track.id)
                  .map((clip) => {
                    const view = previewClip(clip)
                    return (
                      <div
                        key={clip.id}
                        data-clip-id={clip.id}
                        className={[
                          styles.clip,
                          clip.kind === 'audio' ? styles.clipAudio : styles.clipVideo,
                          selected.has(clip.id) ? styles.clipSelected : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        style={{
                          left: view.timelineStart * zoom,
                          width: Math.max(8, view.duration * zoom),
                        }}
                        onPointerDown={(event) => {
                          const rect = event.currentTarget.getBoundingClientRect()
                          const offset = event.clientX - rect.left
                          const edge =
                            offset <= TRIM_HANDLE_PX
                              ? 'start'
                              : rect.width - offset <= TRIM_HANDLE_PX
                                ? 'end'
                                : 'body'
                          onClipPointerDown(event, clip, edge)
                        }}
                      >
                        {clip.transitionIn ? (
                          <span
                            className={styles.clipTransitionIn}
                            style={{
                              width: transitionMarkWidth(clip.transitionIn.duration, view.duration, zoom),
                            }}
                            title={`In · ${clip.transitionIn.duration.toFixed(1)} s`}
                            aria-hidden="true"
                          />
                        ) : null}
                        {clip.transitionOut ? (
                          <span
                            className={styles.clipTransitionOut}
                            style={{
                              width: transitionMarkWidth(clip.transitionOut.duration, view.duration, zoom),
                            }}
                            title={`Out · ${clip.transitionOut.duration.toFixed(1)} s`}
                            aria-hidden="true"
                          />
                        ) : null}
                        <span className={styles.clipHandle} data-edge="start" />
                        <strong>{mediaNames[clip.sourceId] ?? 'Clip'}</strong>
                        <span className={styles.clipHandle} data-edge="end" />
                      </div>
                    )
                  })}
                {dropHint?.trackId === track.id ? (
                  <div className={styles.dropLine} style={{ left: dropHint.time * zoom }} />
                ) : null}
              </div>
            ))}

            {drag?.type === 'marquee' ? (
              <div
                className={styles.marquee}
                style={{
                  left: Math.min(drag.startX, drag.currentX),
                  top: Math.min(drag.startY, drag.currentY),
                  width: Math.abs(drag.currentX - drag.startX),
                  height: Math.abs(drag.currentY - drag.startY),
                }}
              />
            ) : null}

            <div className={styles.playhead} style={{ left: playhead * zoom }} />
          </div>
        </div>
      </div>
    </Panel>
  )
}

interface TrackHeaderProps {
  track: Track
  index: number
  trackCount: number
  canRemove: boolean
  dragging: boolean
  dropTarget: boolean
  onChange: (trackId: string, patch: Partial<Track>) => void
  onDragStart: (event: DragEvent<HTMLElement>, trackId: string) => void
  onDragOver: (event: DragEvent<HTMLElement>, trackId: string) => void
  onDrop: (event: DragEvent<HTMLElement>, trackId: string) => void
  onDragEnd: () => void
}

function TrackHeader({
  track,
  index,
  trackCount,
  canRemove,
  dragging,
  dropTarget,
  onChange,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: TrackHeaderProps) {
  const startHeight = useRef(track.height)
  const startY = useRef(0)

  const onResizeStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    startHeight.current = track.height
    startY.current = event.clientY
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onResizeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      return
    }

    const next = clamp(
      startHeight.current + (event.clientY - startY.current),
      MIN_TRACK_HEIGHT,
      MAX_TRACK_HEIGHT,
    )
    onChange(track.id, { height: next })
  }

  return (
    <div
      className={[
        styles.trackHeader,
        dragging ? styles.trackDragging : '',
        dropTarget ? styles.trackDrop : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ height: track.height }}
      onDragOver={(event) => onDragOver(event, track.id)}
      onDrop={(event) => onDrop(event, track.id)}
    >
      <div className={styles.trackMeta}>
        <span
          className={styles.trackDrag}
          draggable
          title="Drag to reorder"
          aria-label={`Drag track ${track.name}`}
          onDragStart={(event) => onDragStart(event, track.id)}
          onDragEnd={onDragEnd}
        >
          ⋮⋮
        </span>
        <strong>{track.name}</strong>
        <span>{track.type === 'video' ? 'Video' : 'Audio'}</span>
      </div>
      <div className={styles.trackActions}>
        <button
          type="button"
          className={track.locked ? styles.active : undefined}
          onClick={() => onChange(track.id, { locked: !track.locked })}
        >
          {track.locked ? 'Unlock' : 'Lock'}
        </button>
        {track.type === 'video' ? (
          <button
            type="button"
            className={track.hidden ? styles.active : undefined}
            onClick={() => onChange(track.id, { hidden: !track.hidden })}
          >
            {track.hidden ? 'Show' : 'Hide'}
          </button>
        ) : (
          <button
            type="button"
            className={track.muted ? styles.active : undefined}
            onClick={() => onChange(track.id, { muted: !track.muted })}
          >
            {track.muted ? 'Unmute' : 'Mute'}
          </button>
        )}
        <button
          type="button"
          onClick={() => reorderTrack(track.id, -1)}
          disabled={index === 0}
          aria-label="Move track up"
        >
          ↑
        </button>
        <button
          type="button"
          onClick={() => reorderTrack(track.id, 1)}
          disabled={index === trackCount - 1}
          aria-label="Move track down"
        >
          ↓
        </button>
        {canRemove ? (
          <button type="button" onClick={() => removeTrack(track.id)} aria-label={`Remove track ${track.name}`}>
            ×
          </button>
        ) : null}
      </div>
      <div
        className={styles.resizeHandle}
        onPointerDown={onResizeStart}
        onPointerMove={onResizeMove}
        role="separator"
        aria-orientation="horizontal"
        aria-label={`Track height ${track.name}`}
      />
    </div>
  )
}
