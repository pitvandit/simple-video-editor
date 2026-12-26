import { create } from 'zustand'
import { createProject } from '@/project-manager'
import type { Clip, ExportSettings, MediaAsset, Project, ProjectSettings, Track } from '@/types'
import { useHistoryStore } from './historyStore'
import { useMediaRuntimeStore } from './mediaRuntimeStore'

interface ProjectState {
  project: Project
  dirty: boolean
  statusLabel: string
  renameProject: (name: string) => void
  updateSettings: (settings: ProjectSettings) => void
  updateExportSettings: (settings: ExportSettings) => void
  updateTrack: (trackId: string, patch: Partial<Track>) => void
  addMediaAsset: (asset: MediaAsset) => void
  updateMediaAsset: (assetId: string, patch: Partial<MediaAsset>, markDirty?: boolean) => void
  removeMediaAsset: (assetId: string) => void
  replaceTimeline: (timeline: { clips: Clip[]; tracks: Track[] }) => void
  patchClip: (clipId: string, patch: Partial<Clip>) => void
  replaceProject: (project: Project) => void
  closeProject: () => void
  markSaved: () => void
}

function touch(project: Project): Project {
  return {
    ...project,
    updatedAt: new Date().toISOString(),
  }
}

function statusFrom(dirty: boolean, createdAt: string, updatedAt: string): string {
  if (dirty) {
    return 'Niezapisane zmiany'
  }

  return createdAt === updatedAt ? 'Nowy projekt' : 'Projekt lokalny'
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  project: createProject(),
  dirty: false,
  statusLabel: 'Nowy projekt',
  renameProject: (name) => {
    const trimmed = name.trim()
    if (!trimmed || trimmed === get().project.name) {
      return
    }

    const project = touch({
      ...get().project,
      name: trimmed,
      exportSettings: {
        ...get().project.exportSettings,
        fileName: `${trimmed}.${get().project.exportSettings.format}`,
      },
    })

    set({
      project,
      dirty: true,
      statusLabel: statusFrom(true, project.createdAt, project.updatedAt),
    })
  },
  updateSettings: (settings) => {
    const current = get().project
    const project = touch({
      ...current,
      settings,
      exportSettings: {
        ...current.exportSettings,
        fps: settings.fps,
        customWidth: settings.width,
        customHeight: settings.height,
      },
    })

    set({
      project,
      dirty: true,
      statusLabel: statusFrom(true, project.createdAt, project.updatedAt),
    })
  },
  updateExportSettings: (settings) => {
    const current = get().project
    const project = touch({
      ...current,
      exportSettings: settings,
    })

    set({
      project,
      dirty: true,
      statusLabel: statusFrom(true, project.createdAt, project.updatedAt),
    })
  },
  updateTrack: (trackId, patch) => {
    const current = get().project
    const project = touch({
      ...current,
      tracks: current.tracks.map((track) =>
        track.id === trackId ? { ...track, ...patch } : track,
      ),
    })

    set({
      project,
      dirty: true,
      statusLabel: statusFrom(true, project.createdAt, project.updatedAt),
    })
  },
  addMediaAsset: (asset) => {
    const current = get().project
    const project = touch({
      ...current,
      media: [...current.media, asset],
    })

    set({
      project,
      dirty: true,
      statusLabel: statusFrom(true, project.createdAt, project.updatedAt),
    })
  },
  updateMediaAsset: (assetId, patch, markDirty = true) => {
    const current = get().project
    const nextProject = {
      ...current,
      media: current.media.map((asset) =>
        asset.id === assetId ? { ...asset, ...patch } : asset,
      ),
    }
    const project = markDirty ? touch(nextProject) : nextProject
    const dirty = markDirty ? true : get().dirty

    set({
      project,
      dirty,
      statusLabel: statusFrom(dirty, project.createdAt, project.updatedAt),
    })
  },
  removeMediaAsset: (assetId) => {
    const current = get().project
    const project = touch({
      ...current,
      media: current.media.filter((asset) => asset.id !== assetId),
      clips: current.clips.filter((clip) => clip.sourceId !== assetId),
    })

    useMediaRuntimeStore.getState().remove(assetId)
    set({
      project,
      dirty: true,
      statusLabel: statusFrom(true, project.createdAt, project.updatedAt),
    })
  },
  patchClip: (clipId, patch) => {
    const current = get().project
    const project = touch({
      ...current,
      clips: current.clips.map((clip) =>
        clip.id === clipId
          ? {
              ...clip,
              ...patch,
              crop: patch.crop ? { ...patch.crop } : clip.crop,
            }
          : clip,
      ),
    })

    set({
      project,
      dirty: true,
      statusLabel: statusFrom(true, project.createdAt, project.updatedAt),
    })
  },
  replaceTimeline: ({ clips, tracks }) => {
    const current = get().project
    const project = touch({
      ...current,
      clips,
      tracks,
    })

    set({
      project,
      dirty: true,
      statusLabel: statusFrom(true, project.createdAt, project.updatedAt),
    })
  },
  replaceProject: (project) => {
    set({
      project,
      dirty: false,
      statusLabel: statusFrom(false, project.createdAt, project.updatedAt),
    })
  },
  closeProject: () => {
    const project = createProject()
    useHistoryStore.getState().clear()
    useMediaRuntimeStore.getState().clear()
    set({
      project,
      dirty: false,
      statusLabel: 'Nowy projekt',
    })
  },
  markSaved: () => {
    const { project } = get()
    set({
      dirty: false,
      statusLabel: statusFrom(false, project.createdAt, project.updatedAt),
    })
  },
}))
