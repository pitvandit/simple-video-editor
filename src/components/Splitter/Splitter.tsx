import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import styles from './Splitter.module.scss'

interface SplitterProps {
  orientation: 'vertical' | 'horizontal'
  onDrag: (delta: number) => void
  label: string
}

export function Splitter({ orientation, onDrag, label }: SplitterProps) {
  const lastPoint = useRef(0)
  const dragging = useRef(false)

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragging.current = true
    lastPoint.current = orientation === 'vertical' ? event.clientX : event.clientY
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) {
      return
    }

    const point = orientation === 'vertical' ? event.clientX : event.clientY
    const delta = point - lastPoint.current
    lastPoint.current = point
    onDrag(delta)
  }

  const stopDragging = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = false
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <div
      className={`${styles.splitter} ${styles[orientation]}`}
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
    />
  )
}
