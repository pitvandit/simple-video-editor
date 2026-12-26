import { useEffect, useRef, type RefObject } from 'react'
import { useEditorStore, useProjectStore } from '@/state'
import { PreviewEngine } from './PreviewEngine'

export function usePreviewEngine(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  hostRef: RefObject<HTMLDivElement | null>,
): void {
  const engineRef = useRef<PreviewEngine | null>(null)
  const project = useProjectStore((state) => state.project)
  const playhead = useEditorStore((state) => state.playhead)
  const isPlaying = useEditorStore((state) => state.isPlaying)
  const setPlayhead = useEditorStore((state) => state.setPlayhead)
  const setIsPlaying = useEditorStore((state) => state.setIsPlaying)

  useEffect(() => {
    const canvas = canvasRef.current
    const host = hostRef.current
    if (!canvas || !host) {
      return
    }

    const engine = new PreviewEngine(canvas, host)
    engine.setCallbacks(
      (time) => setPlayhead(time),
      () => setIsPlaying(false),
    )
    engineRef.current = engine

    return () => {
      engine.dispose()
      engineRef.current = null
    }
  }, [canvasRef, hostRef, setIsPlaying, setPlayhead])

  useEffect(() => {
    engineRef.current?.setProject(project)
    if (!isPlaying) {
      engineRef.current?.setPlayhead(playhead)
    }
  }, [project, isPlaying, playhead])

  useEffect(() => {
    if (isPlaying) {
      engineRef.current?.play()
    } else {
      engineRef.current?.pause()
    }
  }, [isPlaying])
}
