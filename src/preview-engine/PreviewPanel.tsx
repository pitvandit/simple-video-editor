import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/Button/Button'
import { Panel } from '@/components/Panel/Panel'
import { Timecode } from '@/components/Timecode/Timecode'
import { useEditorStore, useProjectStore } from '@/state'
import { primaryEditableClip } from '@/timeline/clipMath'
import { timelineDuration } from './activeClips'
import { PreviewOverlay } from './PreviewOverlay'
import { usePreviewEngine } from './usePreviewEngine'
import styles from './PreviewPanel.module.scss'

export function PreviewPanel() {
  const project = useProjectStore((state) => state.project)
  const settings = project.settings
  const playhead = useEditorStore((state) => state.playhead)
  const isPlaying = useEditorStore((state) => state.isPlaying)
  const selectedClipIds = useEditorStore((state) => state.selectedClipIds)
  const setPlayhead = useEditorStore((state) => state.setPlayhead)
  const setIsPlaying = useEditorStore((state) => state.setIsPlaying)
  const viewportRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const mediaHostRef = useRef<HTMLDivElement>(null)
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 })
  const [cropMode, setCropMode] = useState(false)
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false)
  const [isFallbackFullscreen, setIsFallbackFullscreen] = useState(false)
  const isFullscreen = isNativeFullscreen || isFallbackFullscreen
  const duration = Math.max(timelineDuration(project.clips), 0.001)
  const selectedClip = useMemo(
    () => primaryEditableClip(project.clips, selectedClipIds),
    [project.clips, selectedClipIds],
  )

  usePreviewEngine(canvasRef, mediaHostRef)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) {
      return
    }

    const updateSize = () => {
      const padding = 24
      const availableWidth = Math.max(0, stage.clientWidth - padding)
      const availableHeight = Math.max(0, stage.clientHeight - padding)
      const aspect = settings.width / settings.height
      let width = availableWidth
      let height = width / aspect

      if (height > availableHeight) {
        height = availableHeight
        width = height * aspect
      }

      setFrameSize({ width, height })
    }

    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [settings.height, settings.width])

  useEffect(() => {
    const onChange = () => {
      setIsNativeFullscreen(document.fullscreenElement === viewportRef.current)
    }

    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  useEffect(() => {
    if (!isFallbackFullscreen) {
      return
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsFallbackFullscreen(false)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isFallbackFullscreen])

  const toggleFullscreen = async () => {
    const viewport = viewportRef.current
    if (!viewport) {
      return
    }

    if (isFallbackFullscreen) {
      setIsFallbackFullscreen(false)
      return
    }

    if (document.fullscreenElement) {
      await document.exitFullscreen()
      return
    }

    try {
      await viewport.requestFullscreen()
      if (document.fullscreenElement !== viewport) {
        setIsFallbackFullscreen(true)
      }
    } catch {
      setIsFallbackFullscreen(true)
    }
  }

  const togglePlayback = () => {
    if (project.clips.length === 0) {
      return
    }
    setIsPlaying(!isPlaying)
  }

  return (
    <Panel title="Preview">
      <div
        className={[styles.preview, isFallbackFullscreen ? styles.fallbackFullscreen : '']
          .filter(Boolean)
          .join(' ')}
        ref={viewportRef}
      >
        <div className={styles.stage} ref={stageRef}>
          <div
            className={styles.frame}
            style={{
              width: frameSize.width,
              height: frameSize.height,
              background: settings.backgroundColor,
            }}
          >
            <canvas ref={canvasRef} className={styles.canvas} />
            <PreviewOverlay
              clip={selectedClip}
              frameWidth={frameSize.width}
              frameHeight={frameSize.height}
              cropMode={cropMode}
            />
            {project.clips.length === 0 ? (
              <span className={styles.placeholder}>
                {settings.width} × {settings.height} · {settings.fps} fps
              </span>
            ) : null}
          </div>
        </div>

        <div className={styles.controls}>
          <Button onClick={togglePlayback} disabled={project.clips.length === 0}>
            {isPlaying ? 'Pause' : 'Play'}
          </Button>
          <Timecode seconds={playhead} fps={settings.fps} />
          <input
            className={styles.scrubber}
            type="range"
            min={0}
            max={duration}
            step={1 / settings.fps}
            value={Math.min(playhead, duration)}
            disabled={project.clips.length === 0}
            aria-label="Przewijanie podglądu"
            onChange={(event) => {
              setIsPlaying(false)
              setPlayhead(Number(event.target.value))
            }}
          />
          <Button
            onClick={() => setCropMode((value) => !value)}
            disabled={!selectedClip || selectedClip.kind === 'audio'}
          >
            {cropMode ? 'Pozycja' : 'Crop'}
          </Button>
          <Button onClick={() => void toggleFullscreen()}>
            {isFullscreen ? 'Zamknij pełny ekran' : 'Pełny ekran'}
          </Button>
        </div>
        <div className={styles.mediaHost} ref={mediaHostRef} aria-hidden="true" />
      </div>
    </Panel>
  )
}
