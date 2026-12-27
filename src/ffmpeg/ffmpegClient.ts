import { FFmpeg } from '@ffmpeg/ffmpeg'
import { toBlobURL } from '@ffmpeg/util'
import classWorkerURL from '@ffmpeg/ffmpeg/worker?worker&url'
import coreURL from '@ffmpeg/core?url'
import wasmURL from '@ffmpeg/core/wasm?url'

let ffmpeg: FFmpeg | null = null
let loading: Promise<FFmpeg> | null = null
let loadingInstance: FFmpeg | null = null

export async function getFFmpeg(): Promise<FFmpeg> {
  if (ffmpeg?.loaded) {
    return ffmpeg
  }

  if (!loading) {
    loading = loadFFmpeg()
  }

  return loading
}

async function loadFFmpeg(): Promise<FFmpeg> {
  const instance = new FFmpeg()
  loadingInstance = instance

  try {
    await instance.load({
      classWorkerURL,
      coreURL: await toBlobURL(coreURL, 'text/javascript'),
      wasmURL: await toBlobURL(wasmURL, 'application/wasm'),
    })

    if (loadingInstance !== instance) {
      instance.terminate()
      throw new DOMException('Export cancelled.', 'AbortError')
    }

    ffmpeg = instance
    return instance
  } finally {
    if (loadingInstance === instance) {
      loadingInstance = null
    }
  }
}

export function terminateFFmpeg(): void {
  loadingInstance?.terminate()
  ffmpeg?.terminate()
  loadingInstance = null
  ffmpeg = null
  loading = null
}

export async function deleteIfExists(instance: FFmpeg, path: string): Promise<void> {
  try {
    await instance.deleteFile(path)
  } catch {
    // Missing temp files are ignored during cleanup.
  }
}

export async function writeFileInChunks(
  instance: FFmpeg,
  path: string,
  file: Blob,
  signal?: AbortSignal,
): Promise<void> {
  const chunkSize = 4 * 1024 * 1024
  const fd = await instance.open(path, 'w', { signal })

  try {
    let offset = 0
    while (offset < file.size) {
      throwIfAborted(signal)
      const chunk = new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer())
      await instance.write(fd, chunk, offset, { signal, transfer: true })
      offset += chunk.byteLength
    }
  } finally {
    await instance.close(fd)
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Export cancelled.', 'AbortError')
  }
}
