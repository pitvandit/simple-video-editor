import { create } from 'zustand'
import { revokeAllObjectUrls, revokeObjectUrl } from '@/media-import/objectUrls'
import type { MediaRuntimeStatus } from '@/types'

export interface MediaRuntimeRecord {
  file: File | null
  handle: FileSystemFileHandle | null
  objectUrl: string | null
  thumbnailUrl: string | null
  status: MediaRuntimeStatus
  error: string | null
}

interface MediaRuntimeState {
  records: Record<string, MediaRuntimeRecord>
  upsert: (id: string, record: MediaRuntimeRecord) => void
  patch: (id: string, patch: Partial<MediaRuntimeRecord>) => void
  remove: (id: string) => void
  clear: () => void
}

function releaseRecord(record: MediaRuntimeRecord | undefined): void {
  if (!record) {
    return
  }

  revokeObjectUrl(record.objectUrl)
  revokeObjectUrl(record.thumbnailUrl)
}

export const useMediaRuntimeStore = create<MediaRuntimeState>((set, get) => ({
  records: {},
  upsert: (id, record) => {
    set({
      records: {
        ...get().records,
        [id]: record,
      },
    })
  },
  patch: (id, patch) => {
    const current = get().records[id]
    if (!current) {
      return
    }

    set({
      records: {
        ...get().records,
        [id]: { ...current, ...patch },
      },
    })
  },
  remove: (id) => {
    const current = get().records[id]
    releaseRecord(current)
    const next = { ...get().records }
    delete next[id]
    set({ records: next })
  },
  clear: () => {
    for (const record of Object.values(get().records)) {
      releaseRecord(record)
    }
    revokeAllObjectUrls()
    set({ records: {} })
  },
}))
