import type { ProjectDocument } from '@/types'

const DB_NAME = 'localcut'
const DB_VERSION = 1
const HANDLE_STORE = 'handles'
const SESSION_STORE = 'session'
const SESSION_KEY = 'current'

interface HandleRecord {
  key: string
  projectId: string
  assetId: string
  fingerprint: string
  handle: FileSystemFileHandle
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(HANDLE_STORE)) {
        const store = db.createObjectStore(HANDLE_STORE, { keyPath: 'key' })
        store.createIndex('projectId', 'projectId', { unique: false })
        store.createIndex('fingerprint', 'fingerprint', { unique: false })
      }
      if (!db.objectStoreNames.contains(SESSION_STORE)) {
        db.createObjectStore(SESSION_STORE)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Nie udało się otworzyć magazynu lokalnego.'))
  })
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Błąd magazynu lokalnego.'))
  })
}

export function fingerprintKey(fingerprint: {
  name: string
  sizeBytes: number
  lastModified: number
}): string {
  return `${fingerprint.name}::${fingerprint.sizeBytes}::${fingerprint.lastModified}`
}

export function localHandleKey(fingerprint: {
  name: string
  sizeBytes: number
  lastModified: number
}): string {
  return `fp:${fingerprintKey(fingerprint)}`
}

export async function saveMediaHandle(
  projectId: string,
  assetId: string,
  fingerprint: { name: string; sizeBytes: number; lastModified: number },
  handle: FileSystemFileHandle,
): Promise<void> {
  const db = await openDatabase()
  try {
    const tx = db.transaction(HANDLE_STORE, 'readwrite')
    const store = tx.objectStore(HANDLE_STORE)
    const fingerprintValue = fingerprintKey(fingerprint)
    const records: HandleRecord[] = [
      {
        key: `${projectId}:${assetId}`,
        projectId,
        assetId,
        fingerprint: fingerprintValue,
        handle,
      },
      {
        key: localHandleKey(fingerprint),
        projectId,
        assetId,
        fingerprint: fingerprintValue,
        handle,
      },
    ]
    for (const record of records) {
      await requestToPromise(store.put(record))
    }
  } finally {
    db.close()
  }
}

export async function readMediaHandle(
  projectId: string,
  assetId: string,
  fingerprint: { name: string; sizeBytes: number; lastModified: number },
  handleKey?: string | null,
): Promise<FileSystemFileHandle | null> {
  const db = await openDatabase()
  try {
    const tx = db.transaction(HANDLE_STORE, 'readonly')
    const store = tx.objectStore(HANDLE_STORE)
    const keys = [handleKey, `${projectId}:${assetId}`, localHandleKey(fingerprint)].filter(
      (key): key is string => Boolean(key),
    )

    for (const key of keys) {
      const exact = await requestToPromise(store.get(key))
      if (isHandleRecord(exact)) {
        return exact.handle
      }
    }

    const matches = await requestToPromise(store.index('fingerprint').getAll(fingerprintKey(fingerprint)))
    const first = matches.find(isHandleRecord)
    return first?.handle ?? null
  } finally {
    db.close()
  }
}

export async function saveSessionDocument(document: ProjectDocument): Promise<void> {
  const db = await openDatabase()
  try {
    const tx = db.transaction(SESSION_STORE, 'readwrite')
    await requestToPromise(tx.objectStore(SESSION_STORE).put(document, SESSION_KEY))
  } finally {
    db.close()
  }
}

export async function readSessionDocument(): Promise<ProjectDocument | null> {
  const db = await openDatabase()
  try {
    const tx = db.transaction(SESSION_STORE, 'readonly')
    const value = await requestToPromise(tx.objectStore(SESSION_STORE).get(SESSION_KEY))
    return isProjectDocument(value) ? value : null
  } finally {
    db.close()
  }
}

export async function clearSessionDocument(): Promise<void> {
  const db = await openDatabase()
  try {
    const tx = db.transaction(SESSION_STORE, 'readwrite')
    await requestToPromise(tx.objectStore(SESSION_STORE).delete(SESSION_KEY))
  } finally {
    db.close()
  }
}

function isHandleRecord(value: unknown): value is HandleRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    'handle' in value &&
    typeof (value as HandleRecord).assetId === 'string'
  )
}

function isProjectDocument(value: unknown): value is ProjectDocument {
  return (
    typeof value === 'object' &&
    value !== null &&
    'version' in value &&
    'project' in value
  )
}
