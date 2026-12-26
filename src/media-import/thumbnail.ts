import { createObjectUrl } from './objectUrls'

const THUMB_WIDTH = 160
const THUMB_HEIGHT = 90

let worker: Worker | null = null
let requestId = 0
const pending = new Map<
  string,
  { resolve: (blob: Blob) => void; reject: (error: Error) => void }
>()

export async function createThumbnail(objectUrl: string, duration: number): Promise<string> {
  const video = document.createElement('video')
  video.preload = 'auto'
  video.muted = true
  video.playsInline = true
  video.src = objectUrl
  video.style.position = 'fixed'
  video.style.left = '-9999px'
  video.style.width = '160px'
  video.style.height = '90px'
  document.body.appendChild(video)

  try {
    await waitFor(video, 'loadeddata', 15000)
    const seekTime = Math.min(Math.max(duration * 0.1, 0), Math.max(duration - 0.05, 0))
    if (seekTime > 0) {
      video.currentTime = seekTime
      await waitFor(video, 'seeked', 10000)
    }

    const canvas = document.createElement('canvas')
    canvas.width = THUMB_WIDTH
    canvas.height = THUMB_HEIGHT
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Brak kontekstu Canvas.')
    }

    context.fillStyle = '#000'
    context.fillRect(0, 0, THUMB_WIDTH, THUMB_HEIGHT)

    const scale = Math.min(THUMB_WIDTH / video.videoWidth, THUMB_HEIGHT / video.videoHeight)
    const drawWidth = video.videoWidth * scale
    const drawHeight = video.videoHeight * scale
    context.drawImage(
      video,
      (THUMB_WIDTH - drawWidth) / 2,
      (THUMB_HEIGHT - drawHeight) / 2,
      drawWidth,
      drawHeight,
    )

    const bitmap = await createImageBitmap(canvas)
    const blob = await encodeThumbnail(bitmap)
    return createObjectUrl(blob)
  } finally {
    video.removeAttribute('src')
    video.load()
    video.remove()
  }
}

async function encodeThumbnail(bitmap: ImageBitmap): Promise<Blob> {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    bitmap.close()
    throw new Error('Worker miniatur jest niedostępny.')
  }

  const thumbnailWorker = getWorker()
  const id = `thumb-${requestId}`
  requestId += 1

  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    thumbnailWorker.postMessage({ id, bitmap, quality: 0.72 }, [bitmap])
  })
}

function getWorker(): Worker {
  if (worker) {
    return worker
  }

  worker = new Worker(new URL('../workers/thumbnail.worker.ts', import.meta.url), {
    type: 'module',
  })

  worker.onmessage = (event: MessageEvent<{ id: string; blob?: Blob; error?: string }>) => {
    const request = pending.get(event.data.id)
    if (!request) {
      return
    }

    pending.delete(event.data.id)
    if (event.data.blob) {
      request.resolve(event.data.blob)
      return
    }

    request.reject(new Error(event.data.error ?? 'Błąd miniatury.'))
  }

  worker.onerror = () => {
    for (const request of pending.values()) {
      request.reject(new Error('Worker miniatur zakończył się błędem.'))
    }
    pending.clear()
  }

  return worker
}

function waitFor(target: HTMLMediaElement, eventName: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error('Przekroczono czas generowania miniatury.'))
    }, timeoutMs)

    const onSuccess = () => {
      cleanup()
      resolve()
    }

    const onError = () => {
      cleanup()
      reject(new Error('Nie udało się odczytać klatki miniatury.'))
    }

    const cleanup = () => {
      window.clearTimeout(timeout)
      target.removeEventListener(eventName, onSuccess)
      target.removeEventListener('error', onError)
    }

    target.addEventListener(eventName, onSuccess)
    target.addEventListener('error', onError)
  })
}
