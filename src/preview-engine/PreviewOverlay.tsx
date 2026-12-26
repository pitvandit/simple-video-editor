import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { layoutClipLayer } from '@/composition'
import { useEditorStore, useProjectStore } from '@/state'
import type { Clip } from '@/types'
import { commitTimelineChange, currentTimelineSnapshot } from '@/timeline/commands'
import styles from './PreviewPanel.module.scss'

interface PreviewOverlayProps {
  clip: Clip | null
  frameWidth: number
  frameHeight: number
  cropMode: boolean
}

export function PreviewOverlay({ clip, frameWidth, frameHeight, cropMode }: PreviewOverlayProps) {
  const settings = useProjectStore((state) => state.project.settings)
  const media = useProjectStore((state) => state.project.media)
  const patchClip = useProjectStore((state) => state.patchClip)
  const dragRef = useRef<{
    mode: 'move' | 'crop'
    edge?: 'top' | 'right' | 'bottom' | 'left'
    startX: number
    startY: number
    origin: Clip
    before: ReturnType<typeof currentTimelineSnapshot>
  } | null>(null)

  if (!clip || clip.kind === 'audio' || frameWidth <= 0 || frameHeight <= 0) {
    return null
  }

  const asset = media.find((item) => item.id === clip.sourceId)
  const sourceWidth = asset?.width || 1
  const sourceHeight = asset?.height || 1
  const layout = layoutClipLayer(clip, sourceWidth, sourceHeight, settings)
  const scaleX = frameWidth / settings.width
  const scaleY = frameHeight / settings.height
  const box = {
    left: layout.dest.x * scaleX,
    top: layout.dest.y * scaleY,
    width: layout.dest.width * scaleX,
    height: layout.dest.height * scaleY,
  }

  const onPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    mode: 'move' | 'crop',
    edge?: 'top' | 'right' | 'bottom' | 'left',
  ) => {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    useEditorStore.getState().setSelectedClipIds([clip.id])
    dragRef.current = {
      mode,
      edge,
      startX: event.clientX,
      startY: event.clientY,
      origin: { ...clip, crop: { ...clip.crop } },
      before: currentTimelineSnapshot(),
    }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) {
      return
    }

    const deltaX = (event.clientX - drag.startX) / scaleX
    const deltaY = (event.clientY - drag.startY) / scaleY
    if (drag.mode === 'move') {
      patchClip(clip.id, {
        positionX: drag.origin.positionX + deltaX,
        positionY: drag.origin.positionY + deltaY,
      })
      return
    }

    if (!drag.edge) {
      return
    }

    const sourceDeltaX = (deltaX / Math.max(layout.dest.width, 1)) * layout.source.width
    const sourceDeltaY = (deltaY / Math.max(layout.dest.height, 1)) * layout.source.height
    const crop = { ...drag.origin.crop }
    if (drag.edge === 'left') crop.left = Math.max(0, drag.origin.crop.left + sourceDeltaX)
    if (drag.edge === 'right') crop.right = Math.max(0, drag.origin.crop.right - sourceDeltaX)
    if (drag.edge === 'top') crop.top = Math.max(0, drag.origin.crop.top + sourceDeltaY)
    if (drag.edge === 'bottom') crop.bottom = Math.max(0, drag.origin.crop.bottom - sourceDeltaY)
    patchClip(clip.id, { crop })
  }

  const onPointerUp = () => {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag) {
      return
    }

    const after = currentTimelineSnapshot()
    if (JSON.stringify(drag.before.clips) === JSON.stringify(after.clips)) {
      return
    }

    useProjectStore.getState().replaceTimeline(drag.before)
    commitTimelineChange(drag.mode === 'move' ? 'Przesuń klip w podglądzie' : 'Zmień crop', after)
  }

  return (
    <div className={styles.overlay}>
      <div
        className={styles.selection}
        style={box}
        onPointerDown={(event) => onPointerDown(event, cropMode ? 'crop' : 'move')}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        {cropMode
          ? (['top', 'right', 'bottom', 'left'] as const).map((edge) => (
              <div
                key={edge}
                className={`${styles.cropHandle} ${styles[edge]}`}
                onPointerDown={(event) => onPointerDown(event, 'crop', edge)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
              />
            ))
          : null}
      </div>
    </div>
  )
}
