export function secondsToTimecode(seconds: number, fps: number): string {
  const safeFps = Math.max(1, Math.round(fps))
  const totalFrames = Math.max(0, Math.round(seconds * safeFps))
  const frames = totalFrames % safeFps
  const totalSeconds = Math.floor(totalFrames / safeFps)
  const secs = totalSeconds % 60
  const totalMinutes = Math.floor(totalSeconds / 60)
  const minutes = totalMinutes % 60
  const hours = Math.floor(totalMinutes / 60)

  return [hours, minutes, secs, frames]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
}

export function formatFps(fps: number | null): string {
  if (!fps || !Number.isFinite(fps) || fps <= 0) {
    return 'FPS —'
  }

  const rounded = Math.round(fps)
  if (Math.abs(fps - rounded) < 0.15) {
    return `${rounded} fps`
  }

  return `${fps.toFixed(2)} fps`
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '—'
  }

  const total = Math.round(seconds)
  const secs = total % 60
  const minutes = Math.floor(total / 60) % 60
  const hours = Math.floor(total / 3600)

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }

  return `${minutes}:${String(secs).padStart(2, '0')}`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '—'
  }

  if (bytes < 1024) {
    return `${bytes} B`
  }

  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unitIndex = 0

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`
}
