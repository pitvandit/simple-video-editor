import { useState } from 'react'
import { Button } from '@/components/Button/Button'
import {
  applyLoadedProject,
  clearProjectSession,
  openProjectFile,
  saveProjectFile,
} from '@/project-manager'
import { useEditorStore, useHistoryStore, useProjectStore } from '@/state'
import styles from './Topbar.module.scss'

interface TopbarProps {
  onOpenSettings: () => void
  onOpenExport: () => void
  onCloseProject: () => void
}

export function Topbar({ onOpenSettings, onOpenExport, onCloseProject }: TopbarProps) {
  const projectId = useProjectStore((state) => state.project.id)
  const projectName = useProjectStore((state) => state.project.name)
  const statusLabel = useProjectStore((state) => state.statusLabel)
  const dirty = useProjectStore((state) => state.dirty)
  const clipCount = useProjectStore((state) => state.project.clips.length)
  const renameProject = useProjectStore((state) => state.renameProject)
  const closeProject = useProjectStore((state) => state.closeProject)
  const markSaved = useProjectStore((state) => state.markSaved)
  const canUndo = useHistoryStore((state) => state.canUndo)
  const canRedo = useHistoryStore((state) => state.canRedo)
  const undo = useHistoryStore((state) => state.undo)
  const redo = useHistoryStore((state) => state.redo)
  const resetUi = useEditorStore((state) => state.resetUi)
  const [draftName, setDraftName] = useState(projectName)
  const [draftProjectId, setDraftProjectId] = useState(projectId)
  const [busy, setBusy] = useState(false)

  if (projectId !== draftProjectId) {
    setDraftProjectId(projectId)
    setDraftName(projectName)
  }

  const commitName = () => {
    renameProject(draftName)
    setDraftName(useProjectStore.getState().project.name)
  }

  const handleSave = async () => {
    setBusy(true)
    try {
      const result = await saveProjectFile(useProjectStore.getState().project)
      if (result !== 'cancelled') {
        markSaved()
      }
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Nie udało się zapisać projektu.')
    } finally {
      setBusy(false)
    }
  }

  const handleOpen = async () => {
    if (dirty && !window.confirm('Otworzyć inny projekt? Niezapisane zmiany zostaną utracone.')) {
      return
    }

    setBusy(true)
    try {
      const project = await openProjectFile()
      if (project) {
        await applyLoadedProject(project)
      }
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Nie udało się otworzyć projektu.')
    } finally {
      setBusy(false)
    }
  }

  const handleClose = () => {
    if (dirty && !window.confirm('Zamknąć projekt? Niezapisane zmiany zostaną utracone.')) {
      return
    }

    closeProject()
    resetUi()
    void clearProjectSession()
    onCloseProject()
  }

  return (
    <header className={styles.topbar}>
      <div className={styles.brand}>
        <span className={styles.logo} aria-hidden="true">
          LC
        </span>
        <strong>LocalCut</strong>
      </div>

      <div className={styles.project}>
        <input
          className={styles.name}
          value={draftName}
          aria-label="Nazwa projektu"
          onChange={(event) => {
            const nextName = event.target.value
            setDraftName(nextName)
            renameProject(nextName)
          }}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur()
            }
          }}
        />
        <span className={styles.status}>{statusLabel}</span>
      </div>

      <div className={styles.actions}>
        <Button onClick={() => void handleOpen()} disabled={busy} title="Otwórz projekt JSON">
          Otwórz
        </Button>
        <Button onClick={() => void handleSave()} disabled={busy} title="Zapisz projekt JSON">
          Zapisz
        </Button>
        <Button onClick={undo} disabled={!canUndo} title="Cofnij">
          Undo
        </Button>
        <Button onClick={redo} disabled={!canRedo} title="Ponów">
          Redo
        </Button>
        <Button onClick={onOpenSettings}>Project Settings</Button>
        <Button onClick={handleClose}>Zamknij</Button>
        <Button
          variant="accent"
          onClick={onOpenExport}
          disabled={clipCount === 0}
          title={clipCount === 0 ? 'Dodaj klipy na timeline, aby eksportować' : 'Eksportuj film'}
        >
          Export
        </Button>
      </div>
    </header>
  )
}
