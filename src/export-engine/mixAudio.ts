import { clipSpeed, sourceSpan, transitionFactors } from '@/composition'
import { deleteIfExists, getFFmpeg, writeFileInChunks } from '@/ffmpeg'
import { audibleClips, collectActiveClips, timelineDuration } from '@/preview-engine/activeClips'
import { useMediaRuntimeStore } from '@/state'
import type { Clip, Project } from '@/types'
import { throwIfAborted } from './abort'

const SAMPLE_RATE = 48000
const LARGE_FILE_BYTES = 64 * 1024 * 1024

export interface AudioMixResult {
  wav: Uint8Array | null
  warnings: string[]
}

export async function mixProjectAudio(
  project: Project,
  signal: AbortSignal,
): Promise<AudioMixResult> {
  const warnings: string[] = []
  const duration = timelineDuration(project.clips)
  if (duration <= 0) {
    return { wav: null, warnings }
  }

  const sourceIds = collectAudibleSourceIds(project)
  if (sourceIds.size === 0) {
    return { wav: null, warnings }
  }

  const decoded = new Map<string, AudioBuffer>()
  for (const sourceId of sourceIds) {
    throwIfAborted(signal)
    const file = useMediaRuntimeStore.getState().records[sourceId]?.file
    const asset = project.media.find((item) => item.id === sourceId)
    if (!asset?.hasAudio) {
      continue
    }
    if (!file) {
      warnings.push(`Brak lokalnego pliku audio dla ${asset.name}.`)
      continue
    }

    try {
      const buffer = await decodeSourceAudio(file, signal)
      if (buffer) {
        decoded.set(sourceId, buffer)
      } else if (asset?.hasAudio) {
        warnings.push(`Nie udało się odczytać audio z ${asset.name}. Eksportuję bez tej ścieżki.`)
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw error
      }
      warnings.push(
        `Nie udało się zdekodować audio z ${asset.name}. Format może być nieobsługiwany.`,
      )
    }
  }

  if (decoded.size === 0) {
    return { wav: null, warnings }
  }

  const offline = new OfflineAudioContext(2, Math.ceil(duration * SAMPLE_RATE), SAMPLE_RATE)

  for (const clip of project.clips) {
    const buffer = decoded.get(clip.sourceId)
    const track = project.tracks.find((item) => item.id === clip.trackId)
    if (!buffer || !track || track.muted) {
      continue
    }

    if (!isClipAudible(clip, project)) {
      continue
    }

    const source = offline.createBufferSource()
    const gain = offline.createGain()
    source.buffer = buffer
    source.playbackRate.value = clipSpeed(clip)
    applyClipGain(gain.gain, clip, project.exportSettings.fps)
    source.connect(gain)
    gain.connect(offline.destination)
    source.start(clip.timelineStart, clip.sourceStart, sourceSpan(clip))
  }

  throwIfAborted(signal)
  const mixed = await offline.startRendering()
  decoded.clear()
  return { wav: encodeWav(mixed), warnings }
}

function collectAudibleSourceIds(project: Project): Set<string> {
  const ids = new Set<string>()
  const frames = Math.max(1, Math.round(timelineDuration(project.clips) * project.exportSettings.fps))
  for (let index = 0; index < frames; index += 1) {
    const time = index / project.exportSettings.fps
    for (const item of audibleClips(collectActiveClips(project, time), project.clips)) {
      const asset = project.media.find((media) => media.id === item.clip.sourceId)
      if (asset?.hasAudio) {
        ids.add(item.clip.sourceId)
      }
    }
  }
  return ids
}

function isClipAudible(clip: Clip, project: Project): boolean {
  const track = project.tracks.find((item) => item.id === clip.trackId)
  if (!track || track.muted) {
    return false
  }

  if (clip.kind === 'audio' || track.type === 'audio') {
    return true
  }

  const hasCompanion = project.clips.some(
    (item) => item.kind === 'audio' && item.sourceId === clip.sourceId,
  )
  return !hasCompanion
}

function applyClipGain(gain: AudioParam, clip: Clip, fps: number): void {
  const step = 1 / Math.max(fps, 1)
  gain.setValueAtTime(clipGainAt(clip, clip.timelineStart), clip.timelineStart)
  for (let time = clip.timelineStart + step; time < clip.timelineStart + clip.duration; time += step) {
    gain.linearRampToValueAtTime(clipGainAt(clip, time), time)
  }
  gain.linearRampToValueAtTime(
    clipGainAt(clip, clip.timelineStart + clip.duration - 0.0001),
    clip.timelineStart + clip.duration,
  )
}

function clipGainAt(clip: Clip, time: number): number {
  const factors = transitionFactors(clip, time)
  return Math.max(0, Math.min(1, clip.volume * factors.volume))
}

async function decodeSourceAudio(file: File, signal: AbortSignal): Promise<AudioBuffer | null> {
  throwIfAborted(signal)

  if (file.size <= LARGE_FILE_BYTES) {
    try {
      const context = new AudioContext()
      const buffer = await Promise.race([
        context.decodeAudioData(await file.arrayBuffer()),
        timeoutReject(8000, 'Przekroczono czas dekodowania audio.'),
      ])
      await context.close()
      return buffer
    } catch {
      // Fall through to FFmpeg extraction for containers the browser cannot decode.
    }
  }

  return extractAudioWithFFmpeg(file, signal)
}

async function extractAudioWithFFmpeg(file: File, signal: AbortSignal): Promise<AudioBuffer | null> {
  const ffmpeg = await getFFmpeg()
  const inputName = `audio-src-${crypto.randomUUID()}`
  const outputName = `${inputName}.wav`

  try {
    await writeFileInChunks(ffmpeg, inputName, file, signal)
    throwIfAborted(signal)
    const code = await ffmpeg.exec(
      ['-i', inputName, '-vn', '-ac', '2', '-ar', String(SAMPLE_RATE), outputName],
      20000,
      { signal },
    )
    if (code !== 0) {
      return null
    }

    const wav = await ffmpeg.readFile(outputName, 'binary', { signal })
    if (typeof wav === 'string') {
      return null
    }

    const copy = new Uint8Array(wav.byteLength)
    copy.set(wav)
    const context = new AudioContext()
    const buffer = await context.decodeAudioData(copy.buffer)
    await context.close()
    return buffer
  } finally {
    await deleteIfExists(ffmpeg, inputName)
    await deleteIfExists(ffmpeg, outputName)
  }
}

function encodeWav(buffer: AudioBuffer): Uint8Array {
  const channels = Math.min(2, buffer.numberOfChannels)
  const samples = buffer.length
  const bytesPerSample = 2
  const dataSize = samples * channels * bytesPerSample
  const output = new ArrayBuffer(44 + dataSize)
  const view = new DataView(output)

  writeString(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeString(view, 8, 'WAVE')
  writeString(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, buffer.sampleRate, true)
  view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true)
  view.setUint16(32, channels * bytesPerSample, true)
  view.setUint16(34, 16, true)
  writeString(view, 36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < samples; i += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(channel)[i] ?? 0))
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      offset += 2
    }
  }

  return new Uint8Array(output)
}

function writeString(view: DataView, offset: number, value: string): void {
  for (let i = 0; i < value.length; i += 1) {
    view.setUint8(offset + i, value.charCodeAt(i))
  }
}

function timeoutReject(ms: number, message: string): Promise<never> {
  return new Promise((_, reject) => {
    window.setTimeout(() => reject(new Error(message)), ms)
  })
}
