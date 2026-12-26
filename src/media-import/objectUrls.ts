const urls = new Set<string>()

export function createObjectUrl(source: Blob): string {
  const url = URL.createObjectURL(source)
  urls.add(url)
  return url
}

export function revokeObjectUrl(url: string | null | undefined): void {
  if (!url) {
    return
  }

  URL.revokeObjectURL(url)
  urls.delete(url)
}

export function revokeAllObjectUrls(): void {
  for (const url of urls) {
    URL.revokeObjectURL(url)
  }
  urls.clear()
}
