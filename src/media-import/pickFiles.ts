import { supportsFileSystemAccess } from '@/utils/featureDetection'
import { VIDEO_PICKER_TYPES } from './formats'

export interface PickedVideoFile {
  file: File
  handle: FileSystemFileHandle | null
}

export async function pickVideoFilesWithHandles(
  multiple = true,
): Promise<PickedVideoFile[] | null> {
  if (!supportsFileSystemAccess() || !window.showOpenFilePicker) {
    return null
  }

  try {
    const handles = await window.showOpenFilePicker({
      multiple,
      types: VIDEO_PICKER_TYPES,
      excludeAcceptAllOption: false,
    })

    const picked: PickedVideoFile[] = []
    for (const handle of handles) {
      picked.push({
        file: await handle.getFile(),
        handle,
      })
    }
    return picked
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return []
    }
    return null
  }
}

export function pickedFilesFromDrop(dataTransfer: DataTransfer): Promise<PickedVideoFile[]> {
  const items = [...dataTransfer.items].filter((item) => item.kind === 'file')
  if (items.length === 0) {
    return Promise.resolve(
      [...dataTransfer.files].map((file) => ({
        file,
        handle: null,
      })),
    )
  }

  const jobs = items.map((item) => resolveDroppedItem(item))
  return Promise.all(jobs).then((picked) => picked.filter((item): item is PickedVideoFile => item !== null))
}

async function resolveDroppedItem(item: DataTransferItem): Promise<PickedVideoFile | null> {
  const fallbackFile = item.getAsFile()
  const handlePromise =
    typeof item.getAsFileSystemHandle === 'function'
      ? item.getAsFileSystemHandle()
      : Promise.resolve(null)

  try {
    const handle = await handlePromise
    if (handle?.kind === 'file') {
      const fileHandle = handle as FileSystemFileHandle
      return {
        file: await fileHandle.getFile(),
        handle: fileHandle,
      }
    }
  } catch {
    // Fall back to the File object from the drop event.
  }

  return fallbackFile ? { file: fallbackFile, handle: null } : null
}
