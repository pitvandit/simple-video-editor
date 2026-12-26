export function supportsFileSystemAccess(): boolean {
  return typeof window !== 'undefined' && 'showOpenFilePicker' in window
}

export function supportsShowSaveFilePicker(): boolean {
  return typeof window !== 'undefined' && 'showSaveFilePicker' in window
}

export function isChromium(): boolean {
  return typeof navigator !== 'undefined' && /Chrome|Chromium|Edg/.test(navigator.userAgent)
}
