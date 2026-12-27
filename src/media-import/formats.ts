export const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.webm', '.avi'] as const

export const VIDEO_ACCEPT =
  '.mp4,.mov,.webm,.avi,video/mp4,video/quicktime,video/webm,video/x-msvideo'

export const VIDEO_PICKER_TYPES = [
  {
    description: 'Video',
    accept: {
      'video/mp4': ['.mp4'],
      'video/quicktime': ['.mov'],
      'video/webm': ['.webm'],
      'video/x-msvideo': ['.avi'],
    },
  },
]

export function getFileExtension(name: string): string {
  const index = name.lastIndexOf('.')
  return index >= 0 ? name.slice(index).toLowerCase() : ''
}

export function isSupportedVideoFile(file: File): boolean {
  const extension = getFileExtension(file.name)
  if (VIDEO_EXTENSIONS.includes(extension as (typeof VIDEO_EXTENSIONS)[number])) {
    return true
  }

  return file.type.startsWith('video/')
}
