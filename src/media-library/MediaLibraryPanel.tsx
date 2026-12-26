import { useMemo, useRef, useState, type DragEvent } from 'react'
import { Button } from '@/components/Button/Button'
import { Panel } from '@/components/Panel/Panel'
import {
  VIDEO_ACCEPT,
  attachMediaFile,
  importVideoFiles,
  missingMediaAssets,
  pickVideoFilesWithHandles,
  pickedFilesFromDrop,
  relinkPickedFiles,
  requestStoredHandleAccess,
  type PickedVideoFile,
} from '@/media-import'
import { applyLoadedProject, readProjectFile } from '@/project-manager'
import { useMediaRuntimeStore, useProjectStore } from '@/state'
import { MEDIA_DRAG_TYPE } from '@/timeline/constants'
import { formatBytes, formatDuration, formatFps } from '@/utils/time'
import styles from './MediaLibraryPanel.module.scss'

const LARGE_FILE_BYTES = 1024 * 1024 * 1024

export function MediaLibraryPanel() {
  const projectId = useProjectStore((state) => state.project.id)
  const media = useProjectStore((state) => state.project.media)
  const removeMediaAsset = useProjectStore((state) => state.removeMediaAsset)
  const records = useMediaRuntimeStore((state) => state.records)
  const inputRef = useRef<HTMLInputElement>(null)
  const relinkInputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const missing = useMemo(
    () => media.filter((asset) => (records[asset.id]?.status ?? 'missing') !== 'ready'),
    [media, records],
  )
  const missingNeedAccess = missing.filter(
    (asset) => records[asset.id]?.error === 'Przywróć dostęp do pliku źródłowego.',
  )
  const missingGone = missing.filter((asset) =>
    records[asset.id]?.error?.startsWith('Nie znaleziono pliku źródłowego'),
  )
  const largeFiles = media.filter((asset) => asset.sizeBytes >= LARGE_FILE_BYTES)

  const runImport = async (files: PickedVideoFile[]) => {
    if (files.length === 0) {
      return
    }

    setImporting(true)
    setNotice(null)
    try {
      const result = await importVideoFiles(files)
      const parts = [
        result.imported > 0 ? `Zaimportowano ${result.imported}.` : null,
        result.failed > 0 ? `Nie udało się odczytać ${result.failed}.` : null,
        ...result.messages,
      ].filter(Boolean)
      setNotice(parts.join(' ') || null)
    } finally {
      setImporting(false)
    }
  }

  const onImportClick = async () => {
    const picked = await pickVideoFilesWithHandles()
    if (picked) {
      await runImport(picked)
      return
    }

    inputRef.current?.click()
  }

  const onInputChange = async (files: FileList | null) => {
    if (!files) {
      return
    }

    await runImport([...files].map((file) => ({ file, handle: null })))
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    const pickedPromise = pickedFilesFromDrop(event.dataTransfer)
    void handleLibraryDrop(pickedPromise)
  }

  const handleLibraryDrop = async (pickedPromise: Promise<PickedVideoFile[]>) => {
    const picked = await pickedPromise
    const projectFile = picked.find((item) => item.file.name.toLowerCase().endsWith('.json'))?.file
    if (projectFile) {
      if (
        useProjectStore.getState().dirty &&
        !window.confirm('Otworzyć inny projekt? Niezapisane zmiany zostaną utracone.')
      ) {
        return
      }

      try {
        const project = await readProjectFile(projectFile)
        await applyLoadedProject(project)
        setNotice(`Wczytano projekt ${project.name}.`)
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Nie udało się otworzyć projektu.')
      }
      return
    }

    await runImport(picked)
  }

  const relinkMissing = async () => {
    setImporting(true)
    setNotice(null)
    try {
      await requestStoredHandleAccess(projectId, missingMediaAssets())
      const stillMissing = missingMediaAssets()
      if (stillMissing.length === 0) {
        setNotice('Przywrócono dostęp do plików źródłowych.')
        return
      }

      const picked = await pickVideoFilesWithHandles(true)
      if (picked && picked.length > 0) {
        const result = await relinkPickedFiles(picked)
        setNotice(
          result.unmatched.length > 0
            ? `Podłączono ${result.relinked}. Nie dopasowano: ${result.unmatched.join(', ')}.`
            : `Ponownie podłączono ${result.relinked} plików.`,
        )
        return
      }

      if (picked === null) {
        relinkInputRef.current?.click()
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Nie udało się podłączyć plików.')
    } finally {
      setImporting(false)
    }
  }

  const relinkOne = async (assetId: string) => {
    const picked = await pickVideoFilesWithHandles(false)
    const file = picked?.[0]
    if (file) {
      await attachMediaFile(assetId, file.file, file.handle)
      return
    }

    if (picked === null) {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = VIDEO_ACCEPT
      input.addEventListener('change', () => {
        const next = input.files?.[0]
        if (next) {
          void attachMediaFile(assetId, next, null)
        }
      })
      input.click()
    }
  }

  return (
    <Panel
      title="Media Library"
      actions={
        <Button onClick={() => void onImportClick()} disabled={importing}>
          Import Video
        </Button>
      }
    >
      <div
        className={styles.library}
        onDragEnter={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragOver={(event) => {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node)) {
            return
          }
          setDragging(false)
        }}
        onDrop={(event) => void onDrop(event)}
      >
        <input
          ref={inputRef}
          className={styles.hiddenInput}
          type="file"
          accept={VIDEO_ACCEPT}
          multiple
          onChange={(event) => void onInputChange(event.target.files)}
        />
        <input
          ref={relinkInputRef}
          className={styles.hiddenInput}
          type="file"
          accept={VIDEO_ACCEPT}
          multiple
          onChange={(event) => {
            const files = event.target.files
            if (!files) {
              return
            }
            void relinkPickedFiles([...files].map((file) => ({ file, handle: null }))).then((result) => {
              setNotice(`Ponownie podłączono ${result.relinked} plików.`)
            })
            event.target.value = ''
          }}
        />

        <div className={`${styles.dropzone} ${dragging ? styles.dropzoneActive : ''}`}>
          Upuść pliki MP4, MOV, WebM lub AVI. Materiały zostają na tym komputerze.
        </div>

        {missing.length > 0 ? (
          <div className={styles.missing}>
            <p>
              {missingGone.length === missing.length
                ? `Nie znaleziono ${missing.length} ${
                    missing.length === 1 ? 'pliku źródłowego' : 'plików źródłowych'
                  }. ${missing.length === 1 ? 'Wskaż go ponownie.' : 'Wskaż je ponownie.'}`
                : missingNeedAccess.length > 0
                  ? `Brak dostępu do ${missing.length} ${
                      missing.length === 1 ? 'pliku źródłowego' : 'plików źródłowych'
                    }. Przywróć dostęp albo wskaż plik, jeśli nie ma go już na dysku.`
                  : `Brak dostępu do ${missing.length} ${
                      missing.length === 1 ? 'pliku źródłowego' : 'plików źródłowych'
                    }. JSON projektu nie zawiera filmów — wskaż je ponownie.`}
            </p>
            <Button onClick={() => void relinkMissing()} disabled={importing}>
              {missingNeedAccess.length > 0 && missingGone.length === 0
                ? 'Przywróć dostęp'
                : 'Wskaż pliki'}
            </Button>
          </div>
        ) : null}

        {largeFiles.length > 0 ? (
          <p className={styles.notice}>
            Duże pliki zostają na dysku. Podgląd dekoduje tylko widoczne warstwy, ale eksport może
            zużyć dużo pamięci.
          </p>
        ) : null}

        {notice ? <p className={styles.notice}>{notice}</p> : null}

        {media.length === 0 ? (
          <p className={styles.empty}>Brak zaimportowanych materiałów.</p>
        ) : (
          <ul className={styles.list}>
            {media.map((asset) => {
              const runtime = records[asset.id]
              const status = runtime?.status ?? 'missing'

              return (
                <li
                  key={asset.id}
                  className={styles.item}
                  draggable={status === 'ready'}
                  onDragStart={(event) => {
                    event.dataTransfer.setData(MEDIA_DRAG_TYPE, asset.id)
                    event.dataTransfer.setData('text/plain', asset.id)
                    event.dataTransfer.effectAllowed = 'copy'
                  }}
                >
                  <div className={styles.thumb}>
                    {runtime?.thumbnailUrl ? (
                      <img src={runtime.thumbnailUrl} alt="" />
                    ) : (
                      <span>{status === 'loading' ? '…' : 'Brak'}</span>
                    )}
                  </div>
                  <div className={styles.meta}>
                    <strong title={asset.name}>{asset.name}</strong>
                    {status === 'loading' ? (
                      <span>Odczytywanie metadanych…</span>
                    ) : status === 'error' || status === 'missing' ? (
                      <span className={styles.error}>
                        {runtime?.error ?? 'Brak lokalnego pliku. Wskaż go ponownie.'}
                      </span>
                    ) : (
                      <>
                        <span>
                          {formatDuration(asset.duration)} · {asset.width}×{asset.height}
                        </span>
                        <span>
                          {formatFps(asset.fps)} · {formatBytes(asset.sizeBytes)}
                        </span>
                        <span>
                          {asset.codec ?? 'Kodek —'}
                          {asset.hasAudio
                            ? ` · audio${asset.audioChannels ? ` ${asset.audioChannels} ch` : ''}`
                            : ' · bez audio'}
                        </span>
                      </>
                    )}
                  </div>
                  <div className={styles.itemActions}>
                    {status !== 'ready' && status !== 'loading' ? (
                      <button
                        type="button"
                        className={styles.remove}
                        onClick={() => void relinkOne(asset.id)}
                      >
                        Wskaż
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={styles.remove}
                      onClick={() => removeMediaAsset(asset.id)}
                      aria-label={`Usuń ${asset.name}`}
                    >
                      Usuń
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Panel>
  )
}
