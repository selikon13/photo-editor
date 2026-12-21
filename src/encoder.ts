// Background thread: compresses an image to PNG without blocking the editor
self.onmessage = async (e: MessageEvent<{ id: number; bitmap: ImageBitmap }>) => {
  const { id, bitmap } = e.data
  try {
    const c = new OffscreenCanvas(bitmap.width, bitmap.height)
    c.getContext('2d')!.drawImage(bitmap, 0, 0)
    self.postMessage({ id, blob: await c.convertToBlob() })
  } catch { self.postMessage({ id }) }
  bitmap.close()
}
