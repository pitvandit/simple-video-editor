export async function readSlice(
  file: File,
  start: number,
  length: number,
): Promise<Uint8Array> {
  const safeStart = Math.max(0, start)
  const end = Math.min(file.size, safeStart + Math.max(0, length))
  if (end <= safeStart) {
    return new Uint8Array()
  }

  const buffer = await file.slice(safeStart, end).arrayBuffer()
  return new Uint8Array(buffer)
}

export function readFourCC(bytes: Uint8Array, offset: number): string {
  if (offset < 0 || offset + 4 > bytes.length) {
    return ''
  }

  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  )
}

export function readU16(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1]
}

export function readU32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  )
}

export function readU64(bytes: Uint8Array, offset: number): number {
  const high = readU32(bytes, offset)
  const low = readU32(bytes, offset + 4)
  return high * 2 ** 32 + low
}
