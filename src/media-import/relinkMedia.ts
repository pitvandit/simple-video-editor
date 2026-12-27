import { localHandleKey, readMediaHandle, saveMediaHandle } from '@/project-manager/localStore'
import { useMediaRuntimeStore } from '@/state/mediaRuntimeStore'
import { useProjectStore } from '@/state/projectStore'
import type { MediaAsset, MediaFingerprint, MediaLocalRef } from '@/types'
import { isSupportedVideoFile } from './formats'
import { createObjectUrl, revokeObjectUrl } from './objectUrls'
import type { PickedVideoFile } from './pickFiles'
import { createThumbnail } from './thumbnail'

export function fingerprintsEqual(left: MediaFingerprint, right: MediaFingerprint): boolean {
  return (
    left.name === right.name &&
    left.sizeBytes === right.sizeBytes &&
    left.lastModified === right.lastModified
  )
}

export function fingerprintFromFile(file: File): MediaFingerprint {
  return {
    name: file.name,
    sizeBytes: file.size,
    lastModified: file.lastModified,
  }
}

export function findRuntimeFileForAsset(
  asset: MediaAsset,
  media: MediaAsset[],
  records: Record<string, { file: File | null; handle: FileSystemFileHandle | null }>,
): { file: File; handle: FileSystemFileHandle | null } | null {
  const sameId = records[asset.id]
  if (sameId?.file) {
    return { file: sameId.file, handle: sameId.handle }
  }

  const donorAsset = media.find((item) => fingerprintsEqual(item.fingerprint, asset.fingerprint))
  const donor = donorAsset ? records[donorAsset.id] : null
  if (donor?.file) {
    return { file: donor.file, handle: donor.handle }
  }

  return null
}

export function findAssetForFile(file: File, assets = useProjectStore.getState().project.media): MediaAsset | null {
  const fingerprint = fingerprintFromFile(file)
  const exact = assets.find((asset) => fingerprintsEqual(asset.fingerprint, fingerprint))
  if (exact) {
    return exact
  }

  return (
    assets.find(
      (asset) => asset.fingerprint.name === file.name && asset.fingerprint.sizeBytes === file.size,
    ) ?? null
  )
}

export function missingMediaAssets(): MediaAsset[] {
  const records = useMediaRuntimeStore.getState().records
  return useProjectStore.getState().project.media.filter((asset) => {
    const status = records[asset.id]?.status
    return status !== 'ready' && status !== 'loading'
  })
}

export async function attachMediaFile(
  assetId: string,
  file: File,
  handle: FileSystemFileHandle | null,
): Promise<void> {
  if (!isSupportedVideoFile(file)) {
    throw new Error(`Skipped ${file.name}: MP4, MOV, WebM, and AVI are supported.`)
  }

  const current = useMediaRuntimeStore.getState().records[assetId]
  if (current?.objectUrl) {
    revokeObjectUrl(current.objectUrl)
  }
  if (current?.thumbnailUrl) {
    revokeObjectUrl(current.thumbnailUrl)
  }

  const objectUrl = createObjectUrl(file)
  useMediaRuntimeStore.getState().upsert(assetId, {
    file,
    handle,
    objectUrl,
    thumbnailUrl: null,
    status: 'loading',
    error: null,
  })

  try {
    const asset = useProjectStore.getState().project.media.find((item) => item.id === assetId)
    const thumbnailUrl = await createThumbnail(objectUrl, asset?.duration ?? 0)
    useMediaRuntimeStore.getState().patch(assetId, {
      thumbnailUrl,
      status: 'ready',
      error: null,
    })

    const projectId = useProjectStore.getState().project.id
    if (handle && asset) {
      await rememberMediaHandle(projectId, assetId, file, asset.fingerprint, handle)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not attach the file.'
    useMediaRuntimeStore.getState().patch(assetId, {
      status: 'error',
      error: `${file.name}: ${message}`,
    })
    throw error
  }
}

export async function relinkPickedFiles(files: PickedVideoFile[]): Promise<{
  relinked: number
  unmatched: string[]
}> {
  let relinked = 0
  const unmatched: string[] = []

  for (const picked of files) {
    const asset = findAssetForFile(picked.file)
    if (!asset) {
      unmatched.push(picked.file.name)
      continue
    }

    await attachMediaFile(asset.id, picked.file, picked.handle)
    relinked += 1
  }

  return { relinked, unmatched }
}

export async function restoreMediaHandles(projectId: string, assets: MediaAsset[]): Promise<number> {
  let restored = 0

  for (const asset of assets) {
    const runtime = useMediaRuntimeStore.getState().records[asset.id]
    if (runtime?.status === 'ready' && runtime.file) {
      continue
    }

    const handle = await readMediaHandle(
      projectId,
      asset.id,
      asset.fingerprint,
      asset.localRef?.handleKey,
    )
    if (!handle) {
      continue
    }

    try {
      const permission = handle.queryPermission
        ? await handle.queryPermission({ mode: 'read' })
        : 'granted'
      if (permission !== 'granted') {
        rememberMissingHandle(asset.id, handle, 'Restore access to the source file.')
        continue
      }

      const file = await handle.getFile()
      await attachMediaFile(asset.id, file, handle)
      restored += 1
    } catch (error) {
      rememberMissingHandle(
        asset.id,
        null,
        isMissingFileError(error)
          ? 'Source file not found. Select it again.'
          : 'Select the source file again. The project JSON does not contain the video.',
      )
    }
  }

  return restored
}

export async function requestStoredHandleAccess(
  projectId: string,
  assets: MediaAsset[],
): Promise<number> {
  const pending = assets.flatMap((asset) => {
    const runtime = useMediaRuntimeStore.getState().records[asset.id]
    if (runtime?.status === 'ready') {
      return []
    }

    return [{ asset, handle: runtime?.handle ?? null, granted: false }]
  })

  const permissionTask = Promise.all(
    pending.map(async (item) => {
      if (!item.handle) {
        return
      }

      item.granted = await requestHandleReadPermission(item.handle)
    }),
  )

  for (const item of pending) {
    if (item.handle) {
      continue
    }

    item.handle = await readMediaHandle(
      projectId,
      item.asset.id,
      item.asset.fingerprint,
      item.asset.localRef?.handleKey,
    )
  }

  await permissionTask

  for (const item of pending) {
    if (!item.handle || item.granted) {
      continue
    }

    item.granted = await requestHandleReadPermission(item.handle)
  }

  let restored = 0
  for (const item of pending) {
    if (!item.handle || !item.granted) {
      continue
    }

    try {
      const file = await item.handle.getFile()
      await attachMediaFile(item.asset.id, file, item.handle)
      restored += 1
    } catch (error) {
      rememberMissingHandle(
        item.asset.id,
        isMissingFileError(error) ? null : item.handle,
        isMissingFileError(error)
          ? 'Source file not found. Select it again.'
          : 'Select the source file again. The project JSON does not contain the video.',
      )
    }
  }

  return restored
}

async function requestHandleReadPermission(handle: FileSystemFileHandle): Promise<boolean> {
  try {
    if (!handle.requestPermission) {
      return true
    }

    const permission = await handle.requestPermission({ mode: 'read' })
    return permission === 'granted'
  } catch {
    return false
  }
}

export function markProjectMediaMissing(assets: MediaAsset[]): void {
  for (const asset of assets) {
    const current = useMediaRuntimeStore.getState().records[asset.id]
    if (current?.status === 'ready' || current?.status === 'loading') {
      continue
    }

    useMediaRuntimeStore.getState().upsert(asset.id, {
      file: null,
      handle: current?.handle ?? null,
      objectUrl: null,
      thumbnailUrl: null,
      status: 'missing',
      error:
        current?.error ??
        (current?.handle
          ? 'Restore access to the source file.'
          : 'Select the source file again. The project JSON does not contain the video.'),
    })
  }
}

export function localRefFromHandle(file: File, handle: FileSystemFileHandle | null): MediaLocalRef | null {
  if (!handle) {
    return null
  }

  return {
    handleKey: localHandleKey(fingerprintFromFile(file)),
    name: file.name,
  }
}

async function rememberMediaHandle(
  projectId: string,
  assetId: string,
  file: File,
  fingerprint: MediaFingerprint,
  handle: FileSystemFileHandle,
): Promise<void> {
  await saveMediaHandle(projectId, assetId, fingerprint, handle)
  useProjectStore.getState().updateMediaAsset(
    assetId,
    {
      localRef: localRefFromHandle(file, handle),
    },
    false,
  )
}

function rememberMissingHandle(
  assetId: string,
  handle: FileSystemFileHandle | null,
  error: string,
): void {
  useMediaRuntimeStore.getState().upsert(assetId, {
    file: null,
    handle,
    objectUrl: null,
    thumbnailUrl: null,
    status: 'missing',
    error,
  })
}

function isMissingFileError(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'NotReadableError')
}
