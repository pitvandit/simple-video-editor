import type { FFmpeg } from '@ffmpeg/ffmpeg'
import { deleteIfExists } from '@/ffmpeg'
import type { ExportSettings, Project } from '@/types'
import { throwIfAborted } from './abort'
import { mimeForFormat, outputFileName, resolveExportSize } from './settings'

export interface EncodeInput {
  ffmpeg: FFmpeg
  project: Project
  settings: ExportSettings
  frameCount: number
  audioWav: Uint8Array | null
  signal: AbortSignal
  onProgress: (ratio: number) => void
}

export interface EncodeResult {
  blob: Blob
  fileName: string
  mimeType: string
}

export async function encodeExport(input: EncodeInput): Promise<EncodeResult> {
  const { ffmpeg, project, settings, frameCount, audioWav, signal, onProgress } = input
  const size = resolveExportSize(settings, project.settings)
  const fileName = outputFileName(settings)
  const outputName = `output.${settings.format}`
  const logs: string[] = []

  const onLog = ({ message }: { message: string }) => {
    logs.push(message)
    if (logs.length > 40) {
      logs.shift()
    }
  }
  const onEncodeProgress = ({ progress }: { progress: number }) => {
    onProgress(Math.max(0, Math.min(1, progress)))
  }

  ffmpeg.on('log', onLog)
  ffmpeg.on('progress', onEncodeProgress)

  try {
    if (audioWav) {
      await ffmpeg.writeFile('mix.wav', audioWav, { signal, transfer: true })
    }

    throwIfAborted(signal)
    const args = buildEncodeArgs({
      settings,
      width: size.width,
      height: size.height,
      hasAudio: Boolean(audioWav),
      outputName,
    })
    const code = await ffmpeg.exec(args, -1, { signal })
    if (code !== 0) {
      throw new Error(formatEncodeError(settings, logs))
    }

    const data = await ffmpeg.readFile(outputName, 'binary', { signal })
    if (typeof data === 'string' || data.byteLength === 0) {
      throw new Error('FFmpeg nie zwrócił pliku wyjściowego.')
    }

    const copy = new Uint8Array(data.byteLength)
    copy.set(data)
    return {
      blob: new Blob([copy], { type: mimeForFormat(settings.format) }),
      fileName,
      mimeType: mimeForFormat(settings.format),
    }
  } finally {
    ffmpeg.off('log', onLog)
    ffmpeg.off('progress', onEncodeProgress)
    await cleanupEncodeFiles(ffmpeg, frameCount, Boolean(audioWav), outputName)
  }
}

function buildEncodeArgs({
  settings,
  width,
  height,
  hasAudio,
  outputName,
}: {
  settings: ExportSettings
  width: number
  height: number
  hasAudio: boolean
  outputName: string
}): string[] {
  const args = ['-framerate', String(settings.fps), '-i', 'frame_%06d.jpg']
  if (hasAudio) {
    args.push('-i', 'mix.wav')
  }

  args.push('-vf', `scale=${width}:${height}:flags=lanczos,format=yuv420p`)

  if (settings.format === 'webm') {
    args.push(
      '-c:v',
      'libvpx-vp9',
      '-crf',
      String(vp9Crf(settings.crf)),
      '-b:v',
      `${Math.max(100, settings.bitrateKbps)}k`,
      '-row-mt',
      '1',
      '-deadline',
      'good',
      '-cpu-used',
      '4',
    )
    if (hasAudio) {
      args.push('-c:a', 'libopus', '-b:a', `${Math.max(32, settings.audioBitrateKbps)}k`)
    } else {
      args.push('-an')
    }
  } else {
    args.push(
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      String(clampCrf(settings.crf)),
      '-maxrate',
      `${Math.max(100, settings.bitrateKbps)}k`,
      '-bufsize',
      `${Math.max(200, settings.bitrateKbps * 2)}k`,
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
    )
    if (hasAudio) {
      args.push('-c:a', 'aac', '-b:a', `${Math.max(32, settings.audioBitrateKbps)}k`)
    } else {
      args.push('-an')
    }
  }

  if (hasAudio) {
    args.push('-shortest')
  }

  args.push(outputName)
  return args
}

async function cleanupEncodeFiles(
  ffmpeg: FFmpeg,
  frameCount: number,
  hasAudio: boolean,
  outputName: string,
): Promise<void> {
  for (let index = 1; index <= frameCount; index += 1) {
    await deleteIfExists(ffmpeg, frameFileName(index))
  }
  if (hasAudio) {
    await deleteIfExists(ffmpeg, 'mix.wav')
  }
  await deleteIfExists(ffmpeg, outputName)
}

export function frameFileName(index: number): string {
  return `frame_${String(index).padStart(6, '0')}.jpg`
}

function vp9Crf(crf: number): number {
  return Math.max(15, Math.min(50, Math.round(crf + 10)))
}

function clampCrf(crf: number): number {
  return Math.max(0, Math.min(51, Math.round(crf)))
}

function formatEncodeError(settings: ExportSettings, logs: string[]): string {
  const detail = logs.slice(-6).join(' ').trim()
  const codec = settings.format === 'webm' ? 'WebM / VP9' : 'MP4 / H.264'
  if (detail) {
    return `Nie udało się zakodować ${codec}. ${detail}`
  }
  return `Nie udało się zakodować ${codec}. Sprawdź ustawienia eksportu.`
}
