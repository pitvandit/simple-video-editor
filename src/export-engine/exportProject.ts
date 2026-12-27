import { getFFmpeg, terminateFFmpeg } from '@/ffmpeg'
import { timelineDuration } from '@/preview-engine/activeClips'
import type { Project } from '@/types'
import { isAbortError, throwIfAborted } from './abort'
import { encodeExport, frameFileName, type EncodeResult } from './encode'
import { mixProjectAudio } from './mixAudio'
import { FrameRenderer } from './renderFrames'
import { shouldExportAudio } from './settings'

export interface ExportProgress {
  ratio: number
  label: string
}

export interface ExportJobResult extends EncodeResult {
  warnings: string[]
}

export async function exportProject(
  project: Project,
  signal: AbortSignal,
  onProgress: (progress: ExportProgress) => void,
): Promise<ExportJobResult> {
  const duration = timelineDuration(project.clips)
  if (project.clips.length === 0 || duration <= 0) {
    throw new Error('Add clips to the timeline before exporting.')
  }

  const fps = project.exportSettings.fps
  const frameCount = Math.max(1, Math.round(duration * fps))
  if (frameCount > 18000) {
    throw new Error('The timeline is too long to export in the browser. Shorten the edit.')
  }

  const warnings: string[] = []
  const renderer = new FrameRenderer(project)

  try {
    onProgress({ ratio: 0.02, label: 'Loading FFmpeg.wasm…' })
    const ffmpeg = await getFFmpeg()
    throwIfAborted(signal)

    const exportAudio = shouldExportAudio(project)
    if (exportAudio) {
      onProgress({ ratio: 0.06, label: 'Mixing audio…' })
    }
    const audio = exportAudio
      ? await mixProjectAudio(project, signal)
      : { wav: null, warnings: [] as string[] }
    warnings.push(...audio.warnings)

    for (let index = 0; index < frameCount; index += 1) {
      throwIfAborted(signal)
      const time = Math.min(duration - 0.0001, index / fps)
      const jpeg = await renderer.renderJpeg(project, Math.max(0, time), signal)
      await ffmpeg.writeFile(frameFileName(index + 1), jpeg, { signal, transfer: true })
      const ratio = 0.1 + (index + 1) / frameCount * 0.65
      onProgress({
        ratio,
        label: `Rendering frame ${index + 1} / ${frameCount}`,
      })
      await yieldToUi()
    }

    warnings.push(...renderer.warnings)

    onProgress({ ratio: 0.78, label: 'Encoding video…' })
    const encoded = await encodeExport({
      ffmpeg,
      project,
      settings: project.exportSettings,
      frameCount,
      audioWav: audio.wav,
      signal,
      onProgress: (encodeRatio) => {
        onProgress({
          ratio: 0.78 + encodeRatio * 0.2,
          label: 'Encoding video…',
        })
      },
    })

    onProgress({ ratio: 1, label: 'Export finished' })
    return { ...encoded, warnings }
  } catch (error) {
    if (isAbortError(error) || signal.aborted) {
      terminateFFmpeg()
      throw new DOMException('Export cancelled.', 'AbortError')
    }
    throw error
  } finally {
    renderer.dispose()
  }
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0)
  })
}
