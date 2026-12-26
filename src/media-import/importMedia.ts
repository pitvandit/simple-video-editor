import { saveMediaHandle } from '@/project-manager/localStore'
import { localRefFromHandle } from './relinkMedia'
import { useMediaRuntimeStore } from '@/state/mediaRuntimeStore'
import { useProjectStore } from '@/state/projectStore'
import type { MediaAsset, MediaFingerprint } from '@/types'
import { createId } from '@/utils/ids'
import { isSupportedVideoFile } from './formats'
import { createObjectUrl, revokeObjectUrl } from './objectUrls'
import type { PickedVideoFile } from './pickFiles'
import { probeContainer } from './probeContainer'
import { readVideoElement } from './readVideoElement'
import { attachMediaFile, findAssetForFile } from './relinkMedia'
import { createThumbnail } from './thumbnail'

const MAX_PARALLEL_IMPORTS = 2
const LARGE_FILE_BYTES = 1024 * 1024 * 1024

export interface ImportResult {
  imported: number
  skipped: number
  failed: number
  relinked: number
  messages: string[]
}

export async function importVideoFiles(files: PickedVideoFile[]): Promise<ImportResult> {
  const result: ImportResult = {
    imported: 0,
    skipped: 0,
    failed: 0,
    relinked: 0,
    messages: [],
  }

  const queue = [...files]
  const workers = Array.from({ length: Math.min(MAX_PARALLEL_IMPORTS, queue.length) }, async () => {
    while (queue.length > 0) {
      const next = queue.shift()
      if (!next) {
        return
      }

      const outcome = await importSingleVideo(next)
      if (outcome === 'imported') result.imported += 1
      if (outcome === 'skipped') result.skipped += 1
      if (outcome === 'failed') result.failed += 1
      if (outcome === 'relinked') result.relinked += 1
      if (
        typeof outcome === 'string' &&
        outcome !== 'imported' &&
        outcome !== 'skipped' &&
        outcome !== 'failed' &&
        outcome !== 'relinked'
      ) {
        result.messages.push(outcome)
        if (outcome.includes('duży plik')) {
          result.imported += 1
        }
      }
    }
  })

  await Promise.all(workers)

  if (result.skipped > 0) {
    result.messages.push(`Pominięto ${result.skipped} plików już obecnych w bibliotece.`)
  }

  if (result.relinked > 0) {
    result.messages.push(`Ponownie podłączono ${result.relinked} plików.`)
  }

  return result
}

async function importSingleVideo(
  picked: PickedVideoFile,
): Promise<'imported' | 'skipped' | 'relinked' | 'failed' | string> {
  const { file, handle } = picked

  if (!isSupportedVideoFile(file)) {
    return `Pominięto ${file.name}: obsługiwane są MP4, MOV, WebM i AVI.`
  }

  const fingerprint = createFingerprint(file)
  const existing = findAssetForFile(file)
  if (existing) {
    const runtime = useMediaRuntimeStore.getState().records[existing.id]
    if (runtime?.status === 'ready' && hasFingerprint(fingerprint)) {
      return 'skipped'
    }

    try {
      await attachMediaFile(existing.id, file, handle)
      return 'relinked'
    } catch {
      return 'failed'
    }
  }

  const id = createId()
  const placeholder = createPlaceholderAsset(id, file, fingerprint, handle)
  useProjectStore.getState().addMediaAsset(placeholder)
  useMediaRuntimeStore.getState().upsert(id, {
    file,
    handle,
    objectUrl: null,
    thumbnailUrl: null,
    status: 'loading',
    error: null,
  })

  let objectUrl: string | null = null

  try {
    objectUrl = createObjectUrl(file)
    useMediaRuntimeStore.getState().patch(id, { objectUrl })

    const [container, element] = await Promise.all([
      probeContainer(file),
      readVideoElement(objectUrl),
    ])

    const thumbnailUrl = await createThumbnail(objectUrl, element.duration)
    const asset: MediaAsset = {
      ...placeholder,
      duration: element.duration || container.duration || 0,
      width: element.width || container.width || 0,
      height: element.height || container.height || 0,
      fps: container.fps ?? element.fps,
      codec: container.videoCodec,
      hasAudio: container.hasAudio || element.hasAudio,
      audioChannels: container.audioChannels,
    }

    useProjectStore.getState().updateMediaAsset(id, asset)
    useMediaRuntimeStore.getState().patch(id, {
      thumbnailUrl,
      status: 'ready',
      error: null,
    })
    if (handle) {
      await saveMediaHandle(useProjectStore.getState().project.id, id, fingerprint, handle)
      useProjectStore.getState().updateMediaAsset(id, {
        localRef: localRefFromHandle(file, handle),
      })
    }
    if (file.size >= LARGE_FILE_BYTES) {
      return `${file.name}: duży plik zostaje na dysku, ale podgląd i eksport mogą zużyć dużo pamięci.`
    }
    return 'imported'
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Nie udało się zaimportować pliku.'

    if (objectUrl) {
      revokeObjectUrl(objectUrl)
    }

    useMediaRuntimeStore.getState().patch(id, {
      objectUrl: null,
      thumbnailUrl: null,
      status: 'error',
      error: `${file.name}: ${message}`,
    })
    return 'failed'
  }
}

function createFingerprint(file: File): MediaFingerprint {
  return {
    name: file.name,
    sizeBytes: file.size,
    lastModified: file.lastModified,
  }
}

function hasFingerprint(fingerprint: MediaFingerprint): boolean {
  return useProjectStore.getState().project.media.some(
    (asset) =>
      asset.fingerprint.name === fingerprint.name &&
      asset.fingerprint.sizeBytes === fingerprint.sizeBytes &&
      asset.fingerprint.lastModified === fingerprint.lastModified,
  )
}

function createPlaceholderAsset(
  id: string,
  file: File,
  fingerprint: MediaFingerprint,
  handle: FileSystemFileHandle | null,
): MediaAsset {
  return {
    id,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    duration: 0,
    width: 0,
    height: 0,
    fps: null,
    codec: null,
    hasAudio: false,
    audioChannels: null,
    fingerprint,
    localRef: localRefFromHandle(file, handle),
  }
}
