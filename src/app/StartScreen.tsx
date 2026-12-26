import { useState } from 'react'
import { Button } from '@/components/Button/Button'
import { ProjectSettingsModal } from '@/editor'
import { applyLoadedProject, clearProjectSession, openProjectFile } from '@/project-manager'
import { useEditorStore, useProjectStore } from '@/state'
import styles from './StartScreen.module.scss'

interface StartScreenProps {
  onEnterEditor: () => void
}

export function StartScreen({ onEnterEditor }: StartScreenProps) {
  const closeProject = useProjectStore((state) => state.closeProject)
  const resetUi = useEditorStore((state) => state.resetUi)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const startNewProject = () => {
    closeProject()
    resetUi()
    void clearProjectSession()
    setSettingsOpen(true)
  }

  const openExistingProject = async () => {
    setBusy(true)
    setError(null)
    try {
      const project = await openProjectFile()
      if (!project) {
        return
      }

      await applyLoadedProject(project)
      onEnterEditor()
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'Nie udało się otworzyć projektu.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.screen}>
      <main className={styles.main}>
        <div className={styles.brand}>
          <svg className={styles.logo} viewBox="0 0 64 64" aria-hidden="true">
            <rect width="64" height="64" rx="16" fill="#1b1b1b" />
            <rect x="10" y="16" width="44" height="32" rx="4" stroke="#3D8BFF" strokeWidth="3" />
            <path d="M26 24.5v15l15-7.5-15-7.5z" fill="#3D8BFF" />
          </svg>
          <h1>LocalCut</h1>
          <p>Lokalny edytor wideo. Materiały zostają na tym komputerze.</p>
        </div>

        <div className={styles.actions}>
          <Button variant="accent" onClick={startNewProject} disabled={busy}>
            Nowy projekt
          </Button>
          <Button onClick={() => void openExistingProject()} disabled={busy}>
            Otwórz istniejący
          </Button>
        </div>

        {error ? <p className={styles.error}>{error}</p> : null}
      </main>

      <footer className={styles.footer}>Autor: Piotr Czarnecki</footer>

      <ProjectSettingsModal
        open={settingsOpen}
        confirmLabel="Utwórz projekt"
        onClose={() => setSettingsOpen(false)}
        onConfirm={onEnterEditor}
      />
    </div>
  )
}
