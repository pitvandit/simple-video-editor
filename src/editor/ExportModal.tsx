import { useMemo, useRef, useState } from 'react'
import { Button } from '@/components/Button/Button'
import { Modal } from '@/components/Modal/Modal'
import {
  EXPORT_RESOLUTION_PRESETS,
  QUALITY_CRF,
  downloadExport,
  exportProject,
  outputFileName,
  projectHasAudio,
  resolveExportSize,
  saveExportWithPicker,
  type ExportJobResult,
} from '@/export-engine'
import { FPS_OPTIONS } from '@/project-manager'
import { timelineDuration } from '@/preview-engine'
import { useEditorStore, useProjectStore } from '@/state'
import type { ExportFormat, ExportQuality, ExportResolutionPreset, ExportSettings, ProjectFps } from '@/types'
import { even } from '@/utils/math'
import { supportsShowSaveFilePicker } from '@/utils/featureDetection'
import { formatBytes } from '@/utils/time'
import styles from './ExportModal.module.scss'

interface ExportModalProps {
  open: boolean
  onClose: () => void
}

export function ExportModal({ open, onClose }: ExportModalProps) {
  const project = useProjectStore((state) => state.project)
  const updateExportSettings = useProjectStore((state) => state.updateExportSettings)
  const setIsPlaying = useEditorStore((state) => state.setIsPlaying)
  const setExporting = useEditorStore((state) => state.setExporting)
  const [draft, setDraft] = useState<ExportSettings>(project.exportSettings)
  const [wasOpen, setWasOpen] = useState(open)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState(0)
  const [status, setStatus] = useState('Ready to export')
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [result, setResult] = useState<ExportJobResult | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setDraft({
        ...project.exportSettings,
        includeAudio: project.exportSettings.includeAudio !== false,
      })
      setRunning(false)
      setProgress(0)
      setStatus('Ready to export')
      setError(null)
      setWarnings([])
      setResult(null)
    }
  }

  const size = useMemo(() => resolveExportSize(draft, project.settings), [draft, project.settings])
  const duration = timelineDuration(project.clips)
  const hasAudio = projectHasAudio(project)
  const includeAudio = hasAudio && draft.includeAudio !== false
  const canExport = project.clips.length > 0 && duration > 0 && !running

  const patch = (next: Partial<ExportSettings>) => {
    setDraft((current) => ({ ...current, ...next }))
    setResult(null)
    setError(null)
    setWarnings([])
    setProgress(0)
    setStatus('Ready to export')
  }

  const startExport = async () => {
    const settings: ExportSettings = {
      ...draft,
      customWidth: Math.max(16, even(draft.customWidth)),
      customHeight: Math.max(16, even(draft.customHeight)),
      crf: Math.max(0, Math.min(51, Math.round(draft.crf))),
      bitrateKbps: Math.max(100, Math.round(draft.bitrateKbps)),
      audioBitrateKbps: Math.max(32, Math.round(draft.audioBitrateKbps)),
      includeAudio: hasAudio && draft.includeAudio !== false,
      fileName: outputFileName(draft),
      codec: draft.format === 'webm' ? 'vp9' : 'h264',
    }

    updateExportSettings(settings)
    setDraft(settings)
    setIsPlaying(false)
    setExporting(true)
    setRunning(true)
    setResult(null)
    setError(null)
    setWarnings([])
    setProgress(0)
    setStatus('Preparing export…')

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const exported = await exportProject(
        { ...useProjectStore.getState().project, exportSettings: settings },
        controller.signal,
        (event) => {
          setProgress(event.ratio)
          setStatus(event.label)
        },
      )
      setResult(exported)
      setWarnings(exported.warnings)
      setStatus(`Done: ${exported.fileName} · ${formatBytes(exported.blob.size)}`)
      setProgress(1)
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') {
        setStatus('Export cancelled')
        setProgress(0)
      } else {
        setError(caught instanceof Error ? caught.message : 'Export failed.')
        setStatus('Export error')
      }
    } finally {
      abortRef.current = null
      setRunning(false)
      setExporting(false)
    }
  }

  const cancelExport = () => {
    abortRef.current?.abort()
  }

  const handleClose = () => {
    if (running) {
      return
    }
    onClose()
  }

  const saveWithPicker = async () => {
    if (!result) {
      return
    }

    try {
      const saved = await saveExportWithPicker(result.blob, result.fileName)
      if (!saved) {
        downloadExport(result.blob, result.fileName)
      }
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') {
        return
      }
      setError(caught instanceof Error ? caught.message : 'Could not save the file.')
    }
  }

  return (
    <Modal
      title="Export"
      open={open}
      onClose={handleClose}
      wide
      dismissible={!running}
      footer={
        <>
          {running ? (
            <Button variant="danger" onClick={cancelExport}>
              Cancel
            </Button>
          ) : (
            <Button onClick={handleClose}>Close</Button>
          )}
          {result && !running ? (
            <>
              <Button onClick={() => downloadExport(result.blob, result.fileName)}>Download</Button>
              {supportsShowSaveFilePicker() ? (
                <Button onClick={() => void saveWithPicker()}>Save as…</Button>
              ) : null}
            </>
          ) : null}
          <Button variant="accent" onClick={() => void startExport()} disabled={!canExport}>
            Export
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <p className={styles.lead}>
          Rendering and encoding happen locally. FFmpeg.wasm runs in a Web Worker, off the UI
          thread.
        </p>

        <div className={styles.row}>
          <label>
            Format
            <select
              value={draft.format}
              disabled={running}
              onChange={(event) => {
                const format = event.target.value as ExportFormat
                patch({
                  format,
                  codec: format === 'webm' ? 'vp9' : 'h264',
                  fileName: outputFileName({ ...draft, format }),
                })
              }}
            >
              <option value="mp4">MP4 / H.264</option>
              <option value="webm">WebM / VP9</option>
            </select>
          </label>
          <label>
            Codec
            <input
              value={
                includeAudio
                  ? draft.format === 'webm'
                    ? 'VP9 + Opus'
                    : 'H.264 + AAC'
                  : draft.format === 'webm'
                    ? 'VP9'
                    : 'H.264'
              }
              readOnly
            />
          </label>
        </div>

        <label>
          Resolution
          <select
            value={draft.resolution}
            disabled={running}
            onChange={(event) => patch({ resolution: event.target.value as ExportResolutionPreset })}
          >
            <option value="original">Original ({project.settings.width}×{project.settings.height})</option>
            {Object.entries(EXPORT_RESOLUTION_PRESETS).map(([id, preset]) => (
              <option key={id} value={id}>
                {preset.label} ({preset.width}×{preset.height})
              </option>
            ))}
            <option value="custom">Custom</option>
          </select>
        </label>

        {draft.resolution === 'custom' ? (
          <div className={styles.row}>
            <label>
              Width
              <input
                type="number"
                min={16}
                disabled={running}
                value={draft.customWidth}
                onChange={(event) => patch({ customWidth: Number(event.target.value) })}
              />
            </label>
            <label>
              Height
              <input
                type="number"
                min={16}
                disabled={running}
                value={draft.customHeight}
                onChange={(event) => patch({ customHeight: Number(event.target.value) })}
              />
            </label>
          </div>
        ) : (
          <p className={styles.meta}>
            Output: {size.width}×{size.height}
          </p>
        )}

        <div className={styles.row}>
          <label>
            Quality
            <select
              value={draft.quality}
              disabled={running}
              onChange={(event) => {
                const quality = event.target.value as ExportQuality
                patch({ quality, crf: QUALITY_CRF[quality] })
              }}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="very-high">Very High</option>
            </select>
          </label>
          <label>
            CRF
            <input
              type="number"
              min={0}
              max={51}
              disabled={running}
              value={draft.crf}
              onChange={(event) => patch({ crf: Number(event.target.value) })}
            />
          </label>
        </div>

        <div className={styles.row}>
          <label>
            Video bitrate (kbps)
            <input
              type="number"
              min={100}
              disabled={running}
              value={draft.bitrateKbps}
              onChange={(event) => patch({ bitrateKbps: Number(event.target.value) })}
            />
          </label>
          <label>
            Audio bitrate (kbps)
            <input
              type="number"
              min={32}
              disabled={running || !includeAudio}
              value={draft.audioBitrateKbps}
              onChange={(event) => patch({ audioBitrateKbps: Number(event.target.value) })}
            />
          </label>
        </div>

        <label className={[styles.check, !hasAudio ? styles.checkDisabled : ''].filter(Boolean).join(' ')}>
          <input
            type="checkbox"
            checked={!includeAudio}
            disabled={running || !hasAudio}
            onChange={(event) => patch({ includeAudio: !event.target.checked })}
          />
          <span>
            Export without audio
            {!hasAudio ? <small>The timeline has no audio track.</small> : null}
          </span>
        </label>

        <div className={styles.row}>
          <label>
            FPS
            <select
              value={draft.fps}
              disabled={running}
              onChange={(event) => patch({ fps: Number(event.target.value) as ProjectFps })}
            >
              {FPS_OPTIONS.map((fps) => (
                <option key={fps} value={fps}>
                  {fps}
                </option>
              ))}
            </select>
          </label>
          <label>
            File name
            <input
              disabled={running}
              value={draft.fileName}
              onChange={(event) => patch({ fileName: event.target.value })}
            />
          </label>
        </div>

        <div className={styles.progressBlock} data-export-status={running ? 'running' : result ? 'done' : 'idle'}>
          <div className={styles.progressMeta}>
            <span>{status}</span>
            <span>{Math.round(progress * 100)}%</span>
          </div>
          <div
            className={styles.progressTrack}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <div className={styles.progressFill} style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        </div>

        {error ? <p className={styles.error}>{error}</p> : null}
        {warnings.length > 0 ? (
          <ul className={styles.warnings}>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}
        {result ? (
          <p className={styles.success} data-export-ready={result.blob.size}>
            The file is ready locally. You can download it or save it to a folder.
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
