import { useState } from 'react'
import { Panel } from '@/components/Panel/Panel'
import { clipSpeed } from '@/composition'
import { useEditorStore, useProjectStore } from '@/state'
import { MAX_CLIP_SPEED, MIN_CLIP_SPEED, primaryEditableClip } from '@/timeline/clipMath'
import { updateClipProperties } from '@/timeline/clipProperties'
import type { Clip, FitMode, Transition, TransitionType } from '@/types'
import { secondsToTimecode } from '@/utils/time'
import styles from './InspectorPanel.module.scss'

const TRANSITIONS: Array<{ id: TransitionType | 'none'; label: string }> = [
  { id: 'none', label: 'Brak' },
  { id: 'cross-dissolve', label: 'Cross Dissolve' },
  { id: 'fade-in', label: 'Fade In' },
  { id: 'fade-out', label: 'Fade Out' },
  { id: 'fade-to-black', label: 'Fade to Black' },
  { id: 'fade-from-black', label: 'Fade from Black' },
  { id: 'audio-crossfade', label: 'Crossfade Audio' },
]

export function InspectorPanel() {
  const selectedClipIds = useEditorStore((state) => state.selectedClipIds)
  const clips = useProjectStore((state) => state.project.clips)
  const media = useProjectStore((state) => state.project.media)
  const fps = useProjectStore((state) => state.project.settings.fps)
  const selected = clips.filter((clip) => selectedClipIds.includes(clip.id))
  const clip = primaryEditableClip(clips, selectedClipIds)
  const asset = clip ? media.find((item) => item.id === clip.sourceId) : null

  const patch = (next: Partial<Clip>) => {
    if (clip) {
      updateClipProperties(clip.id, next)
    }
  }

  return (
    <Panel title="Inspector">
      <div className={styles.inspector}>
        {selected.length === 0 ? (
          <p className={styles.empty}>Zaznacz klip, aby edytować właściwości.</p>
        ) : selected.length > 1 && !clip ? (
          <p className={styles.empty}>Zaznaczono {selected.length} klipy.</p>
        ) : (
          <p className={styles.clipName}>{asset?.name ?? 'Klip'}</p>
        )}

        {clip ? (
          <div className={styles.fields}>
            <ReadField label="Pozycja na timeline" value={secondsToTimecode(clip.timelineStart, fps)} />
            <ReadField label="Czas rozpoczęcia" value={secondsToTimecode(clip.sourceStart, fps)} />
            <ReadField label="Czas zakończenia" value={secondsToTimecode(clip.sourceEnd, fps)} />
            <ReadField label="Długość" value={secondsToTimecode(clip.duration, fps)} />
            <NumberField
              label="Skala"
              value={Math.round(clip.scale * 100)}
              suffix="%"
              onCommit={(value) => patch({ scale: Math.max(0.01, value / 100) })}
            />
            <NumberField
              label="Pozycja X"
              value={Math.round(clip.positionX)}
              onCommit={(value) => patch({ positionX: value })}
            />
            <NumberField
              label="Pozycja Y"
              value={Math.round(clip.positionY)}
              onCommit={(value) => patch({ positionY: value })}
            />
            <NumberField
              label="Obrót"
              value={clip.rotation}
              suffix="°"
              onCommit={(value) => patch({ rotation: value })}
            />
            <NumberField
              label="Crop top"
              value={Math.round(clip.crop.top)}
              onCommit={(value) => patch({ crop: { ...clip.crop, top: Math.max(0, value) } })}
            />
            <NumberField
              label="Crop bottom"
              value={Math.round(clip.crop.bottom)}
              onCommit={(value) => patch({ crop: { ...clip.crop, bottom: Math.max(0, value) } })}
            />
            <NumberField
              label="Crop left"
              value={Math.round(clip.crop.left)}
              onCommit={(value) => patch({ crop: { ...clip.crop, left: Math.max(0, value) } })}
            />
            <NumberField
              label="Crop right"
              value={Math.round(clip.crop.right)}
              onCommit={(value) => patch({ crop: { ...clip.crop, right: Math.max(0, value) } })}
            />
            <NumberField
              label="Opacity"
              value={Math.round(clip.opacity * 100)}
              suffix="%"
              onCommit={(value) => patch({ opacity: Math.min(1, Math.max(0, value / 100)) })}
            />
            <NumberField
              label="Głośność"
              value={Math.round(clip.volume * 100)}
              suffix="%"
              onCommit={(value) => patch({ volume: Math.min(1, Math.max(0, value / 100)) })}
            />
            <SpeedField
              value={clipSpeed(clip)}
              onCommit={(speed) => patch({ speed })}
            />
            <TransitionField
              label="Przejście wejścia"
              value={clip.transitionIn}
              onCommit={(transition) => patch({ transitionIn: transition })}
            />
            <TransitionField
              label="Przejście wyjścia"
              value={clip.transitionOut}
              onCommit={(transition) => patch({ transitionOut: transition })}
            />
            <label>
              Dopasowanie
              <select
                value={clip.fitMode}
                onChange={(event) => patch({ fitMode: event.target.value as FitMode })}
              >
                <option value="fit">Fit</option>
                <option value="fill">Fill</option>
                <option value="original">Original</option>
              </select>
            </label>
          </div>
        ) : (
          <div className={styles.fields}>
            {[
              'Pozycja na timeline',
              'Czas rozpoczęcia',
              'Czas zakończenia',
              'Długość',
              'Skala',
              'Pozycja X',
              'Pozycja Y',
              'Obrót',
              'Crop top',
              'Crop bottom',
              'Crop left',
              'Crop right',
              'Opacity',
              'Głośność',
              'Prędkość',
              'Przejście wejścia',
              'Przejście wyjścia',
              'Dopasowanie',
            ].map((label) => (
              <ReadField key={label} label={label} value="" />
            ))}
          </div>
        )}
      </div>
    </Panel>
  )
}

function ReadField({ label, value }: { label: string; value: string }) {
  return (
    <label>
      {label}
      <input value={value} disabled readOnly />
    </label>
  )
}

function NumberField({
  label,
  value,
  suffix,
  onCommit,
}: {
  label: string
  value: number
  suffix?: string
  onCommit: (value: number) => void
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        defaultValue={value}
        key={`${label}-${value}`}
        onBlur={(event) => {
          const next = Number(event.target.value)
          if (Number.isFinite(next)) {
            onCommit(next)
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur()
          }
        }}
      />
      {suffix ? <span className={styles.suffix}>{suffix}</span> : null}
    </label>
  )
}

function SpeedField({
  value,
  onCommit,
}: {
  value: number
  onCommit: (speed: number) => void
}) {
  const [draft, setDraft] = useState(value)
  const [dragging, setDragging] = useState(false)
  const shown = dragging ? draft : value

  const commit = (next: number) => {
    setDragging(false)
    if (Math.abs(next - value) > 0.001) {
      onCommit(next)
    }
  }

  return (
    <label>
      Prędkość {shown.toFixed(2)}×
      <input
        type="range"
        min={MIN_CLIP_SPEED}
        max={MAX_CLIP_SPEED}
        step={0.05}
        value={shown}
        aria-label="Prędkość klipu"
        onPointerDown={() => {
          setDraft(value)
          setDragging(true)
        }}
        onKeyDown={() => {
          setDraft(value)
          setDragging(true)
        }}
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={(event) => commit(Number(event.currentTarget.value))}
        onKeyUp={(event) => commit(Number(event.currentTarget.value))}
        onBlur={(event) => commit(Number(event.currentTarget.value))}
      />
    </label>
  )
}

function TransitionField({
  label,
  value,
  onCommit,
}: {
  label: string
  value: Transition | null
  onCommit: (transition: Transition | null) => void
}) {
  return (
    <label>
      {label}
      <select
        value={value?.type ?? 'none'}
        onChange={(event) => {
          const type = event.target.value
          if (type === 'none') {
            onCommit(null)
            return
          }
          onCommit({ type: type as TransitionType, duration: value?.duration ?? 0.5 })
        }}
      >
        {TRANSITIONS.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
      <input
        type="number"
        min={0.1}
        step={0.1}
        disabled={!value}
        defaultValue={value?.duration ?? 0.5}
        key={`${label}-duration-${value?.duration ?? 0}`}
        aria-label={`${label} — czas`}
        onBlur={(event) => {
          if (!value) {
            return
          }
          const duration = Number(event.target.value)
          if (Number.isFinite(duration) && duration > 0) {
            onCommit({ ...value, duration })
          }
        }}
      />
    </label>
  )
}
