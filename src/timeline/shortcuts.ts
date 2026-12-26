import { useEffect } from 'react'
import { applyLoadedProject, openProjectFile, saveProjectFile } from '@/project-manager'
import { useEditorStore, useHistoryStore, useProjectStore } from '@/state'
import {
  deleteSelectedClips,
  duplicateSelectedClips,
  nudgeSelectedClips,
  splitSelectedOrPlayhead,
} from './operations'

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  )
}

export function useTimelineShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || useEditorStore.getState().exporting) {
        return
      }

      const meta = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()

      if (meta && key === 's') {
        event.preventDefault()
        void saveProjectFile(useProjectStore.getState().project).then((result) => {
          if (result !== 'cancelled') {
            useProjectStore.getState().markSaved()
          }
        })
        return
      }

      if (meta && key === 'o') {
        event.preventDefault()
        if (
          useProjectStore.getState().dirty &&
          !window.confirm('Otworzyć inny projekt? Niezapisane zmiany zostaną utracone.')
        ) {
          return
        }
        void openProjectFile().then((project) => {
          if (project) {
            void applyLoadedProject(project)
          }
        })
        return
      }

      if (meta && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) {
          useHistoryStore.getState().redo()
        } else {
          useHistoryStore.getState().undo()
        }
        return
      }

      if (meta && key === 'y') {
        event.preventDefault()
        useHistoryStore.getState().redo()
        return
      }

      if (meta && key === 'd') {
        event.preventDefault()
        duplicateSelectedClips()
        return
      }

      if (meta && key === 'a') {
        event.preventDefault()
        useEditorStore
          .getState()
          .setSelectedClipIds(useProjectStore.getState().project.clips.map((clip) => clip.id))
        return
      }

      if ((meta && key === 'k') || (key === 's' && !meta)) {
        event.preventDefault()
        splitSelectedOrPlayhead()
        return
      }

      if (key === 'delete' || key === 'backspace') {
        event.preventDefault()
        deleteSelectedClips()
        return
      }

      if (key === 'escape') {
        useEditorStore.getState().setSelectedClipIds([])
        return
      }

      if (key === 'arrowleft') {
        event.preventDefault()
        nudgeSelectedClips(event.shiftKey ? -10 : -1)
        return
      }

      if (key === 'arrowright') {
        event.preventDefault()
        nudgeSelectedClips(event.shiftKey ? 10 : 1)
        return
      }

      if (key === ' ' || key === 'spacebar') {
        event.preventDefault()
        const editor = useEditorStore.getState()
        if (useProjectStore.getState().project.clips.length === 0) {
          return
        }
        editor.setIsPlaying(!editor.isPlaying)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
