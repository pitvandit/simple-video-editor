import { getFileExtension } from './formats'
import { readFourCC, readSlice, readU16, readU32, readU64 } from './readSlice'

export interface ContainerInfo {
  duration: number | null
  width: number | null
  height: number | null
  fps: number | null
  videoCodec: string | null
  hasAudio: boolean
  audioCodec: string | null
  audioChannels: number | null
}

const EMPTY_INFO: ContainerInfo = {
  duration: null,
  width: null,
  height: null,
  fps: null,
  videoCodec: null,
  hasAudio: false,
  audioCodec: null,
  audioChannels: null,
}

export async function probeContainer(file: File): Promise<ContainerInfo> {
  const extension = getFileExtension(file.name)

  try {
    if (extension === '.mp4' || extension === '.mov' || file.type.includes('mp4') || file.type.includes('quicktime')) {
      return await probeMp4(file)
    }

    if (extension === '.webm' || file.type.includes('webm')) {
      return await probeWebm(file)
    }

    if (extension === '.avi' || file.type.includes('msvideo') || file.type.includes('avi')) {
      return await probeAvi(file)
    }

    const head = await readSlice(file, 0, Math.min(file.size, 64))
    if (readFourCC(head, 4) === 'ftyp') {
      return await probeMp4(file)
    }
    if (readFourCC(head, 0) === 'RIFF') {
      return await probeAvi(file)
    }
    if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
      return await probeWebm(file)
    }
  } catch {
    return EMPTY_INFO
  }

  return EMPTY_INFO
}

async function probeMp4(file: File): Promise<ContainerInfo> {
  const moov = await locateAndReadBox(file, 'moov')
  if (!moov) {
    return EMPTY_INFO
  }

  const info: ContainerInfo = { ...EMPTY_INFO }
  const movieHeader = findChildBox(moov, 'mvhd')
  if (movieHeader) {
    const version = movieHeader[0]
    if (version === 1) {
      const timescale = readU32(movieHeader, 20)
      const duration = readU64(movieHeader, 24)
      if (timescale > 0) {
        info.duration = duration / timescale
      }
    } else {
      const timescale = readU32(movieHeader, 12)
      const duration = readU32(movieHeader, 16)
      if (timescale > 0) {
        info.duration = duration / timescale
      }
    }
  }

  for (const trak of findChildBoxes(moov, 'trak')) {
    const mdia = findChildBox(trak, 'mdia')
    if (!mdia) {
      continue
    }

    const handler = findChildBox(mdia, 'hdlr')
    const handlerType = handler ? readFourCC(handler, 8) : ''
    const mdhd = findChildBox(mdia, 'mdhd')
    const minf = findChildBox(mdia, 'minf')
    const stbl = minf ? findChildBox(minf, 'stbl') : null
    const stsd = stbl ? findChildBox(stbl, 'stsd') : null
    const stts = stbl ? findChildBox(stbl, 'stts') : null

    if (handlerType === 'vide') {
      const sample = stsd ? readSampleEntry(stsd) : null
      if (sample) {
        info.videoCodec = codecLabel(sample.type)
        if (sample.payload.length >= 28) {
          info.width = readU16(sample.payload, 24)
          info.height = readU16(sample.payload, 26)
        }
      }

      if (mdhd && stts) {
        const timescale = mdhd[0] === 1 ? readU32(mdhd, 20) : readU32(mdhd, 12)
        const entryCount = readU32(stts, 4)
        if (entryCount > 0 && timescale > 0) {
          const sampleDelta = readU32(stts, 12)
          if (sampleDelta > 0) {
            info.fps = Number((timescale / sampleDelta).toFixed(3))
          }
        }
      }
    }

    if (handlerType === 'soun') {
      info.hasAudio = true
      const sample = stsd ? readSampleEntry(stsd) : null
      if (sample) {
        info.audioCodec = codecLabel(sample.type)
        if (sample.payload.length >= 18) {
          info.audioChannels = readU16(sample.payload, 16)
        }
      }
    }
  }

  return info
}

async function probeWebm(file: File): Promise<ContainerInfo> {
  const head = await readSlice(file, 0, Math.min(file.size, 1024 * 1024))
  const text = new TextDecoder('latin1').decode(head)
  const info: ContainerInfo = { ...EMPTY_INFO }

  if (text.includes('V_VP9')) info.videoCodec = 'VP9'
  else if (text.includes('V_VP8')) info.videoCodec = 'VP8'
  else if (text.includes('V_AV1')) info.videoCodec = 'AV1'

  if (text.includes('A_OPUS')) {
    info.hasAudio = true
    info.audioCodec = 'Opus'
  } else if (text.includes('A_VORBIS')) {
    info.hasAudio = true
    info.audioCodec = 'Vorbis'
  }

  return info
}

async function probeAvi(file: File): Promise<ContainerInfo> {
  const head = await readSlice(file, 0, Math.min(file.size, 1024 * 1024))
  if (readFourCC(head, 0) !== 'RIFF' || readFourCC(head, 8) !== 'AVI ') {
    return EMPTY_INFO
  }

  const info: ContainerInfo = { ...EMPTY_INFO }
  let offset = 12

  while (offset + 8 <= head.length) {
    const type = readFourCC(head, offset)
    const size = readU32(head, offset + 4)
    const dataStart = offset + 8

    if (type === 'LIST' && readFourCC(head, dataStart) === 'hdrl') {
      parseAviHeaderList(head.subarray(dataStart + 4, Math.min(head.length, dataStart + size)), info)
    }

    offset = dataStart + size + (size % 2)
  }

  return info
}

function parseAviHeaderList(bytes: Uint8Array, info: ContainerInfo): void {
  let offset = 0
  while (offset + 8 <= bytes.length) {
    const type = readFourCC(bytes, offset)
    const size = readU32(bytes, offset + 4)
    const dataStart = offset + 8

    if (type === 'avih' && size >= 40) {
      const microSecPerFrame = readU32(bytes, dataStart)
      if (microSecPerFrame > 0) {
        info.fps = Number((1_000_000 / microSecPerFrame).toFixed(3))
      }
      info.width = readU32(bytes, dataStart + 32)
      info.height = readU32(bytes, dataStart + 36)
    }

    if (type === 'LIST' && readFourCC(bytes, dataStart) === 'strl') {
      parseAviStream(bytes.subarray(dataStart + 4, Math.min(bytes.length, dataStart + size)), info)
    }

    offset = dataStart + size + (size % 2)
  }
}

function parseAviStream(bytes: Uint8Array, info: ContainerInfo): void {
  let offset = 0
  while (offset + 8 <= bytes.length) {
    const type = readFourCC(bytes, offset)
    const size = readU32(bytes, offset + 4)
    const dataStart = offset + 8

    if (type === 'strh' && size >= 8) {
      const streamType = readFourCC(bytes, dataStart)
      const handler = readFourCC(bytes, dataStart + 4)
      if (streamType === 'vids') {
        info.videoCodec = codecLabel(handler)
      }
      if (streamType === 'auds') {
        info.hasAudio = true
        info.audioCodec = handler.trim() || 'PCM'
      }
    }

    if (type === 'strf' && info.hasAudio && size >= 4 && info.audioChannels == null) {
      info.audioChannels = bytes[dataStart + 2] | (bytes[dataStart + 3] << 8)
    }

    offset = dataStart + size + (size % 2)
  }
}

async function locateAndReadBox(
  file: File,
  type: string,
): Promise<Uint8Array | null> {
  const chunkSize = 1024 * 1024
  let offset = 0
  let carry: Uint8Array = new Uint8Array()

  while (offset < file.size) {
    const chunk = await readSlice(file, offset, Math.min(chunkSize, file.size - offset))
    const buffer = concat(carry, chunk)
    const baseOffset = offset - carry.length

    for (let index = 4; index + 4 <= buffer.length; index += 1) {
      if (readFourCC(buffer, index) !== type) {
        continue
      }

      const boxStart = baseOffset + index - 4
      if (boxStart < 0) {
        continue
      }

      const sizeBytes = await readSlice(file, boxStart, 16)
      if (sizeBytes.length < 8) {
        continue
      }

      let size = readU32(sizeBytes, 0)
      let headerSize = 8
      if (size === 1 && sizeBytes.length >= 16) {
        size = readU64(sizeBytes, 8)
        headerSize = 16
      }

      if (size < headerSize || boxStart + size > file.size) {
        continue
      }

      const maxReadable = Math.min(size, 32 * 1024 * 1024)
      return await readSlice(file, boxStart, maxReadable)
    }

    carry = new Uint8Array(buffer.subarray(Math.max(0, buffer.length - 7)))
    offset += chunk.length
  }

  return null
}

function findChildBox(parent: Uint8Array, type: string): Uint8Array | null {
  return findChildBoxes(parent, type)[0] ?? null
}

function findChildBoxes(parent: Uint8Array, type: string): Uint8Array[] {
  const boxes: Uint8Array[] = []
  const root = readBoxSize(parent, 0)
  let offset = root && root.size === parent.length ? root.headerSize : 0

  while (offset + 8 <= parent.length) {
    const sizeInfo = readBoxSize(parent, offset)
    if (!sizeInfo || offset + sizeInfo.size > parent.length) {
      break
    }

    const boxType = readFourCC(parent, offset + 4)
    const payload = parent.subarray(offset + sizeInfo.headerSize, offset + sizeInfo.size)
    if (boxType === type) {
      boxes.push(payload)
    } else if (CONTAINER_BOXES.has(boxType)) {
      boxes.push(...findChildBoxes(parent.subarray(offset, offset + sizeInfo.size), type))
    }

    offset += sizeInfo.size
  }

  return boxes
}

const CONTAINER_BOXES = new Set([
  'moov',
  'trak',
  'mdia',
  'minf',
  'stbl',
  'edts',
  'dinf',
])

function readSampleEntry(stsd: Uint8Array): { type: string; payload: Uint8Array } | null {
  if (stsd.length < 16) {
    return null
  }

  const entryOffset = 8
  const sizeInfo = readBoxSize(stsd, entryOffset)
  if (!sizeInfo) {
    return null
  }

  return {
    type: readFourCC(stsd, entryOffset + 4),
    payload: stsd.subarray(entryOffset + sizeInfo.headerSize, entryOffset + sizeInfo.size),
  }
}

function readBoxSize(
  bytes: Uint8Array,
  offset: number,
): { size: number; headerSize: number } | null {
  if (offset + 8 > bytes.length) {
    return null
  }

  let size = readU32(bytes, offset)
  let headerSize = 8
  if (size === 1) {
    if (offset + 16 > bytes.length) {
      return null
    }
    size = readU64(bytes, offset + 8)
    headerSize = 16
  } else if (size === 0) {
    size = bytes.length - offset
  }

  if (size < headerSize) {
    return null
  }

  return { size, headerSize }
}

function concat(left: Uint8Array, right: Uint8Array): Uint8Array {
  const result = new Uint8Array(left.length + right.length)
  result.set(left, 0)
  result.set(right, left.length)
  return result
}

function codecLabel(fourCC: string): string {
  const normalized = fourCC.trim().toLowerCase()
  const labels: Record<string, string> = {
    avc1: 'H.264',
    avc3: 'H.264',
    hvc1: 'H.265',
    hev1: 'H.265',
    vp09: 'VP9',
    vp08: 'VP8',
    av01: 'AV1',
    mp4v: 'MPEG-4',
    mp4a: 'AAC',
    'ac-3': 'AC-3',
    ec_3: 'E-AC-3',
    opus: 'Opus',
    sowt: 'PCM',
    twos: 'PCM',
    lpcm: 'PCM',
    raw: 'RAW',
  }

  return labels[normalized] ?? fourCC.trim().toUpperCase()
}
