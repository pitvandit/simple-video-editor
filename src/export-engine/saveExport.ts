import { supportsShowSaveFilePicker } from '@/utils/featureDetection'

export function downloadExport(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function saveExportWithPicker(blob: Blob, fileName: string): Promise<boolean> {
  if (!supportsShowSaveFilePicker() || !window.showSaveFilePicker) {
    return false
  }

  const handle = await window.showSaveFilePicker({
    suggestedName: fileName,
    types: [
      {
        description: fileName.endsWith('.webm') ? 'WebM' : 'MP4',
        accept: fileName.endsWith('.webm')
          ? { 'video/webm': ['.webm'] }
          : { 'video/mp4': ['.mp4'] },
      },
    ],
  })
  const writable = await handle.createWritable()
  await writable.write(blob)
  await writable.close()
  return true
}
