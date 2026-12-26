export interface VideoElementInfo {
  duration: number
  width: number
  height: number
  hasAudio: boolean
  fps: number | null
}

export async function readVideoElement(objectUrl: string): Promise<VideoElementInfo> {
  const video = document.createElement('video')
  video.preload = 'auto'
  video.muted = true
  video.playsInline = true
  video.src = objectUrl
  attachHiddenVideo(video)

  try {
    await waitForEvent(video, 'loadedmetadata', 15000)

    if (!Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error('Nie udało się odczytać długości materiału.')
    }

    if (video.videoWidth <= 0 || video.videoHeight <= 0) {
      throw new Error('Przeglądarka nie potrafi zdekodować obrazu tego pliku.')
    }

    const playback = await inspectPlayback(video)

    return {
      duration: video.duration,
      width: video.videoWidth,
      height: video.videoHeight,
      hasAudio: playback.hasAudio || detectAudio(video),
      fps: playback.fps,
    }
  } finally {
    video.pause()
    video.removeAttribute('src')
    video.load()
    video.remove()
  }
}

function attachHiddenVideo(video: HTMLVideoElement): void {
  video.style.position = 'fixed'
  video.style.left = '-9999px'
  video.style.width = '160px'
  video.style.height = '90px'
  video.style.opacity = '0'
  video.style.pointerEvents = 'none'
  document.body.appendChild(video)
}

async function inspectPlayback(
  video: HTMLVideoElement,
): Promise<{ hasAudio: boolean; fps: number | null }> {
  let hasAudio = false
  let fps: number | null = null

  try {
    await video.play()
  } catch {
    return { hasAudio: detectAudio(video), fps: null }
  }

  const media = video as HTMLVideoElement & {
    captureStream?: () => MediaStream
    mozCaptureStream?: () => MediaStream
  }

  const started = performance.now()
  let frames = 0

  await new Promise<void>((resolve) => {
    const finish = () => resolve()
    const timeout = window.setTimeout(finish, 400)

    const onFrame = () => {
      frames += 1
      if (performance.now() - started >= 350) {
        window.clearTimeout(timeout)
        finish()
        return
      }
      video.requestVideoFrameCallback?.(onFrame)
    }

    if (video.requestVideoFrameCallback) {
      video.requestVideoFrameCallback(onFrame)
    } else {
      window.setTimeout(finish, 200)
    }
  })

  const stream = media.captureStream?.() ?? media.mozCaptureStream?.()
  hasAudio = (stream?.getAudioTracks().length ?? 0) > 0

  const elapsed = (performance.now() - started) / 1000
  const qualityFrames = video.getVideoPlaybackQuality?.().totalVideoFrames ?? 0
  const countedFrames = Math.max(frames, qualityFrames)
  if (countedFrames >= 3 && elapsed > 0) {
    fps = Number((countedFrames / elapsed).toFixed(3))
  }

  video.pause()
  return { hasAudio, fps }
}

function detectAudio(video: HTMLVideoElement): boolean {
  const media = video as HTMLVideoElement & {
    mozHasAudio?: boolean
    audioTracks?: { length: number }
  }

  if (typeof media.mozHasAudio === 'boolean') {
    return media.mozHasAudio
  }

  return Boolean(media.audioTracks && media.audioTracks.length > 0)
}

function waitForEvent(
  target: HTMLMediaElement,
  eventName: string,
  timeoutMs: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error('Przekroczono czas odczytu metadanych.'))
    }, timeoutMs)

    const onSuccess = () => {
      cleanup()
      resolve()
    }

    const onError = () => {
      cleanup()
      reject(new Error('Przeglądarka nie obsługuje tego formatu lub kodeka.'))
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
