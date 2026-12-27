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
    (asset) => records[asset.id]?.error === 'Restore access to the source file.',
  )
  const missingGone = missing.filter((asset) =>
    records[asset.id]?.error?.startsWith('Source file not found'),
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
        result.imported > 0 ? `Imported ${result.imported}.` : null,
        result.failed > 0 ? `Could not read ${result.failed}.` : null,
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
        !window.confirm('Open another project? Unsaved changes will be lost.')
      ) {
        return
      }

      try {
        const project = await readProjectFile(projectFile)
        await applyLoadedProject(project)
        setNotice(`Loaded project ${project.name}.`)
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Could not open the project.')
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
        setNotice('Restored access to the source files.')
        return
      }

      const picked = await pickVideoFilesWithHandles(true)
      if (picked && picked.length > 0) {
        const result = await relinkPickedFiles(picked)
        setNotice(
          result.unmatched.length > 0
            ? `Relinked ${result.relinked}. Unmatched: ${result.unmatched.join(', ')}.`
            : `Relinked ${result.relinked} files.`,
        )
        return
      }

      if (picked === null) {
        relinkInputRef.current?.click()
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not relink the files.')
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
              setNotice(`Relinked ${result.relinked} files.`)
            })
            event.target.value = ''
          }}
        />

        <div className={`${styles.dropzone} ${dragging ? styles.dropzoneActive : ''}`}>
          Drop MP4, MOV, WebM, or AVI files. Media stays on this computer.
        </div>

        {missing.length > 0 ? (
          <div className={styles.missing}>
            <p>
              {missingGone.length === missing.length
                ? `Could not find ${missing.length} source ${
                    missing.length === 1 ? 'file' : 'files'
                  }. Select ${missing.length === 1 ? 'it' : 'them'} again.`
                : missingNeedAccess.length > 0
                  ? `No access to ${missing.length} source ${
                      missing.length === 1 ? 'file' : 'files'
                    }. Restore access, or select the file if it is no longer on disk.`
                  : `No access to ${missing.length} source ${
                      missing.length === 1 ? 'file' : 'files'
                    }. The project JSON does not contain videos — select them again.`}
            </p>
            <Button onClick={() => void relinkMissing()} disabled={importing}>
              {missingNeedAccess.length > 0 && missingGone.length === 0
                ? 'Restore access'
                : 'Select files'}
            </Button>
          </div>
        ) : null}

        {largeFiles.length > 0 ? (
          <p className={styles.notice}>
            Large files stay on disk. Preview decodes only visible layers, but export can use a
            lot of memory.
          </p>
        ) : null}

        {notice ? <p className={styles.notice}>{notice}</p> : null}

        {media.length === 0 ? (
          <p className={styles.empty}>No imported media.</p>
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
                      <span>{status === 'loading' ? '…' : 'None'}</span>
                    )}
                  </div>
                  <div className={styles.meta}>
                    <strong title={asset.name}>{asset.name}</strong>
                    {status === 'loading' ? (
                      <span>Reading metadata…</span>
                    ) : status === 'error' || status === 'missing' ? (
                      <span className={styles.error}>
                        {runtime?.error ?? 'Local file missing. Select it again.'}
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
                          {asset.codec ?? 'Codec —'}
                          {asset.hasAudio
                            ? ` · audio${asset.audioChannels ? ` ${asset.audioChannels} ch` : ''}`
                            : ' · no audio'}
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
                        Select
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={styles.remove}
                      onClick={() => removeMediaAsset(asset.id)}
                      aria-label={`Remove ${asset.name}`}
                    >
                      Remove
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
