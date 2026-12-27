interface ThumbnailRequest {
  id: string
  bitmap: ImageBitmap
  quality: number
}

self.onmessage = async (event: MessageEvent<ThumbnailRequest>) => {
  const { id, bitmap, quality } = event.data

  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('OffscreenCanvas context is unavailable.')
    }

    context.drawImage(bitmap, 0, 0)
    bitmap.close()
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality })
    self.postMessage({ id, blob })
  } catch (error) {
    bitmap.close()
    self.postMessage({
      id,
      error: error instanceof Error ? error.message : 'Could not create the thumbnail.',
    })
  }
}
