import type { Project } from '@/types'
import { createId } from '@/utils/ids'
import {
  createDefaultExportSettings,
  createDefaultSettings,
  createDefaultTracks,
} from './defaults'

export function createProject(name = 'Nowy projekt'): Project {
  const now = new Date().toISOString()
  const settings = createDefaultSettings()

  return {
    id: createId(),
    name,
    createdAt: now,
    updatedAt: now,
    settings,
    media: [],
    tracks: createDefaultTracks(),
    clips: [],
    exportSettings: createDefaultExportSettings(settings.fps, name),
  }
}
