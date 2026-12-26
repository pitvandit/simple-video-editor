import {
  attachMediaFile,
  findRuntimeFileForAsset,
  markProjectMediaMissing,
  restoreMediaHandles,
} from '@/media-import/relinkMedia'
import { useEditorStore } from '@/state/editorStore'
import { useHistoryStore } from '@/state/historyStore'
import { useMediaRuntimeStore } from '@/state/mediaRuntimeStore'
import { useProjectStore } from '@/state/projectStore'
import type { Project } from '@/types'
import { clearSessionDocument, readSessionDocument, saveSessionDocument } from './localStore'
import { parseProjectJson, serializeProject } from './serialize'

let persistTimer = 0
let restoring = false

export async function hydrateProjectSession(): Promise<void> {
  restoring = true
  try {
    const document = await readSessionDocument()
    if (!document) {
      return
    }

    const project = parseProjectJson(JSON.stringify(document))
    await applyLoadedProject(project, false)
  } catch {
    await clearSessionDocument()
  } finally {
    restoring = false
  }
}

export async function applyLoadedProject(project: Project, persist = true): Promise<void> {
  const previousMedia = useProjectStore.getState().project.media
  const previousRecords = { ...useMediaRuntimeStore.getState().records }

  useHistoryStore.getState().clear()
  useEditorStore.getState().resetUi()
  useProjectStore.getState().replaceProject(project)

  for (const asset of project.media) {
    const current = useMediaRuntimeStore.getState().records[asset.id]
    if (current?.file && current.status === 'ready' && current.objectUrl) {
      continue
    }

    const retained = findRuntimeFileForAsset(asset, previousMedia, previousRecords)
    if (!retained) {
      continue
    }

    await attachMediaFile(asset.id, retained.file, retained.handle)
  }

  const nextIds = new Set(project.media.map((asset) => asset.id))
  for (const assetId of Object.keys(useMediaRuntimeStore.getState().records)) {
    if (!nextIds.has(assetId)) {
      useMediaRuntimeStore.getState().remove(assetId)
    }
  }

  await restoreMediaHandles(project.id, project.media)
  markProjectMediaMissing(useProjectStore.getState().project.media)
  if (persist) {
    await saveSessionDocument(serializeProject(useProjectStore.getState().project))
  }
}

export function scheduleSessionPersist(): void {
  if (restoring) {
    return
  }

  window.clearTimeout(persistTimer)
  persistTimer = window.setTimeout(() => {
    const project = useProjectStore.getState().project
    void saveSessionDocument(serializeProject(project))
  }, 250)
}

export async function clearProjectSession(): Promise<void> {
  window.clearTimeout(persistTimer)
  await clearSessionDocument()
}
