import { useEffect, useState } from 'react'
import { Splitter } from '@/components/Splitter/Splitter'
import { ExportModal, ProjectSettingsModal, Topbar } from '@/editor'
import { InspectorPanel } from '@/editor/InspectorPanel'
import { MediaLibraryPanel } from '@/media-library'
import { scheduleSessionPersist } from '@/project-manager'
import { PreviewPanel } from '@/preview-engine/PreviewPanel'
import { useEditorStore, useProjectStore } from '@/state'
import { TimelinePanel } from '@/timeline'
import { useTimelineShortcuts } from '@/timeline/shortcuts'
import styles from './EditorLayout.module.scss'

interface EditorLayoutProps {
  onCloseProject: () => void
}

export function EditorLayout({ onCloseProject }: EditorLayoutProps) {
  const leftPanelWidth = useEditorStore((state) => state.leftPanelWidth)
  const rightPanelWidth = useEditorStore((state) => state.rightPanelWidth)
  const timelineHeight = useEditorStore((state) => state.timelineHeight)
  const setLeftPanelWidth = useEditorStore((state) => state.setLeftPanelWidth)
  const setRightPanelWidth = useEditorStore((state) => state.setRightPanelWidth)
  const setTimelineHeight = useEditorStore((state) => state.setTimelineHeight)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  useTimelineShortcuts()

  useEffect(() => {
    return useProjectStore.subscribe(() => {
      scheduleSessionPersist()
    })
  }, [])

  return (
    <div className={styles.shell}>
      <Topbar
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onCloseProject={onCloseProject}
      />

      <div className={styles.workspace}>
        <div className={styles.mainRow}>
          <div className={styles.side} style={{ width: leftPanelWidth }}>
            <MediaLibraryPanel />
          </div>
          <Splitter
            orientation="vertical"
            label="Zmień szerokość biblioteki mediów"
            onDrag={(delta) => setLeftPanelWidth(leftPanelWidth + delta)}
          />
          <div className={styles.center}>
            <PreviewPanel />
          </div>
          <Splitter
            orientation="vertical"
            label="Zmień szerokość inspectora"
            onDrag={(delta) => setRightPanelWidth(rightPanelWidth - delta)}
          />
          <div className={styles.side} style={{ width: rightPanelWidth }}>
            <InspectorPanel />
          </div>
        </div>

        <Splitter
          orientation="horizontal"
          label="Zmień wysokość timeline"
          onDrag={(delta) => setTimelineHeight(timelineHeight - delta)}
        />

        <div className={styles.timeline} style={{ height: timelineHeight }}>
          <TimelinePanel />
        </div>
      </div>

      <ProjectSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  )
}
