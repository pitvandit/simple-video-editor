import { useMemo, useState } from 'react'
import { Button } from '@/components/Button/Button'
import { Modal } from '@/components/Modal/Modal'
import {
  ASPECT_OPTIONS,
  FPS_OPTIONS,
  RESOLUTION_PRESETS,
  applyAspectRatio,
  detectResolutionPreset,
} from '@/project-manager'
import { useProjectStore } from '@/state'
import type { AspectRatioPreset, ProjectFps, ProjectSettings, ResolutionPresetId } from '@/types'
import { even } from '@/utils/math'
import styles from './ProjectSettingsModal.module.scss'

interface ProjectSettingsModalProps {
  open: boolean
  onClose: () => void
  onConfirm?: () => void
  confirmLabel?: string
}

export function ProjectSettingsModal({
  open,
  onClose,
  onConfirm,
  confirmLabel = 'Zapisz',
}: ProjectSettingsModalProps) {
  const settings = useProjectStore((state) => state.project.settings)
  const updateSettings = useProjectStore((state) => state.updateSettings)
  const [draft, setDraft] = useState<ProjectSettings>(settings)
  const [wasOpen, setWasOpen] = useState(open)

  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setDraft(settings)
    }
  }

  const resolutionPreset = useMemo(
    () => detectResolutionPreset(draft.width, draft.height),
    [draft.height, draft.width],
  )

  const setResolutionPreset = (preset: ResolutionPresetId) => {
    if (preset === 'custom') {
      setDraft((current) => ({ ...current }))
      return
    }

    const next = RESOLUTION_PRESETS[preset]
    setDraft((current) => ({
      ...current,
      width: next.width,
      height: next.height,
      aspectRatio: detectAspect(next.width, next.height),
    }))
  }

  const apply = () => {
    const nextSettings = {
      ...draft,
      width: Math.max(16, even(draft.width)),
      height: Math.max(16, even(draft.height)),
    }

    if (!settingsEqual(settings, nextSettings)) {
      updateSettings(nextSettings)
    }

    onClose()
    onConfirm?.()
  }

  return (
    <Modal
      title="Project Settings"
      open={open}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Anuluj</Button>
          <Button variant="accent" onClick={apply}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <label>
          Rozdzielczość
          <select
            value={resolutionPreset}
            onChange={(event) => setResolutionPreset(event.target.value as ResolutionPresetId)}
          >
            {Object.entries(RESOLUTION_PRESETS).map(([id, preset]) => (
              <option key={id} value={id}>
                {preset.label}
              </option>
            ))}
            <option value="custom">Custom</option>
          </select>
        </label>

        <div className={styles.row}>
          <label>
            Szerokość
            <input
              type="number"
              min={16}
              value={draft.width}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  width: Number(event.target.value),
                  aspectRatio: 'custom',
                }))
              }
            />
          </label>
          <label>
            Wysokość
            <input
              type="number"
              min={16}
              value={draft.height}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  height: Number(event.target.value),
                  aspectRatio: 'custom',
                }))
              }
            />
          </label>
        </div>

        <label>
          FPS
          <select
            value={draft.fps}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                fps: Number(event.target.value) as ProjectFps,
              }))
            }
          >
            {FPS_OPTIONS.map((fps) => (
              <option key={fps} value={fps}>
                {fps}
              </option>
            ))}
          </select>
        </label>

        <label>
          Proporcje
          <select
            value={draft.aspectRatio}
            onChange={(event) => {
              const aspectRatio = event.target.value as AspectRatioPreset
              const size = applyAspectRatio(draft.width, draft.height, aspectRatio)
              setDraft((current) => ({
                ...current,
                aspectRatio,
                width: size.width,
                height: size.height,
              }))
            }}
          >
            {ASPECT_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </Modal>
  )
}

function settingsEqual(left: ProjectSettings, right: ProjectSettings): boolean {
  return (
    left.width === right.width &&
    left.height === right.height &&
    left.fps === right.fps &&
    left.aspectRatio === right.aspectRatio &&
    left.backgroundColor === right.backgroundColor
  )
}

function detectAspect(width: number, height: number): AspectRatioPreset {
  const ratio = width / height
  if (Math.abs(ratio - 16 / 9) < 0.02) return '16:9'
  if (Math.abs(ratio - 9 / 16) < 0.02) return '9:16'
  if (Math.abs(ratio - 1) < 0.02) return '1:1'
  if (Math.abs(ratio - 4 / 3) < 0.02) return '4:3'
  return 'custom'
}
