import { downloadExport } from '@/export-engine/saveExport'
import type { Project } from '@/types'
import { supportsFileSystemAccess, supportsShowSaveFilePicker } from '@/utils/featureDetection'
import { parseProjectJson, serializeProjectJson } from './serialize'

const PROJECT_PICKER_TYPES = [
  {
    description: 'Projekt LocalCut',
    accept: {
      'application/json': ['.json'],
    },
  },
]

export function projectFileName(project: Project): string {
  const base = project.name.trim() || 'projekt'
  return `${base.replace(/[^\w.-]+/g, '_')}.localcut.json`
}

export async function saveProjectFile(project: Project): Promise<'saved' | 'downloaded' | 'cancelled'> {
  const json = serializeProjectJson(project)
  const fileName = projectFileName(project)
  const blob = new Blob([json], { type: 'application/json' })

  if (supportsShowSaveFilePicker() && window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: fileName,
        types: PROJECT_PICKER_TYPES,
      })
      const writable = await handle.createWritable()
      await writable.write(blob)
      await writable.close()
      return 'saved'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled'
      }
    }
  }

  downloadExport(blob, fileName)
  return 'downloaded'
}

export async function openProjectFile(): Promise<Project | null> {
  if (supportsFileSystemAccess() && window.showOpenFilePicker) {
    try {
      const [handle] = await window.showOpenFilePicker({
        multiple: false,
        types: PROJECT_PICKER_TYPES,
        excludeAcceptAllOption: false,
      })
      if (!handle) {
        return null
      }
      const file = await handle.getFile()
      return parseProjectJson(await file.text())
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return null
      }
    }
  }

  const file = await pickJsonFile()
  if (!file) {
    return null
  }
  return parseProjectJson(await file.text())
}

export async function readProjectFile(file: File): Promise<Project> {
  return parseProjectJson(await file.text())
}

function pickJsonFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.addEventListener('change', () => {
      resolve(input.files?.[0] ?? null)
    })
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })
}
