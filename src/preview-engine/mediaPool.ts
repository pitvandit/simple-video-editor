const MAX_ELEMENTS = 8

interface PoolEntry {
  key: string
  element: HTMLVideoElement
  lastUsed: number
}

export class MediaPool {
  private readonly host: HTMLDivElement
  private readonly entries = new Map<string, PoolEntry>()

  constructor(host: HTMLDivElement) {
    this.host = host
  }

  acquire(key: string, objectUrl: string): HTMLVideoElement {
    const existing = this.entries.get(key)
    if (existing) {
      existing.lastUsed = performance.now()
      if (existing.element.src !== objectUrl) {
        existing.element.src = objectUrl
      }
      return existing.element
    }

    if (this.entries.size >= MAX_ELEMENTS) {
      this.evictOldest()
    }

    const element = document.createElement('video')
    element.preload = 'auto'
    element.playsInline = true
    element.muted = true
    element.crossOrigin = 'anonymous'
    element.src = objectUrl
    this.host.appendChild(element)
    this.entries.set(key, { key, element, lastUsed: performance.now() })
    return element
  }

  releaseUnused(activeKeys: Set<string>): void {
    for (const [key, entry] of this.entries) {
      if (activeKeys.has(key)) {
        continue
      }
      entry.element.pause()
    }
  }

  dispose(): void {
    for (const entry of this.entries.values()) {
      entry.element.pause()
      entry.element.removeAttribute('src')
      entry.element.load()
      entry.element.remove()
    }
    this.entries.clear()
  }

  private evictOldest(): void {
    let oldest: PoolEntry | null = null
    for (const entry of this.entries.values()) {
      if (!oldest || entry.lastUsed < oldest.lastUsed) {
        oldest = entry
      }
    }

    if (!oldest) {
      return
    }

    oldest.element.pause()
    oldest.element.removeAttribute('src')
    oldest.element.load()
    oldest.element.remove()
    this.entries.delete(oldest.key)
  }
}
