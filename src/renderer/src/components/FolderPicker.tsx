import { useEffect, useState } from 'react'
import { ChevronLeft, Folder, HardDrive } from 'lucide-react'
import type { FolderListing } from '../lib/webApi'

/**
 * Folder chooser for the web version, where the browser cannot open the
 * server's file dialog. It only shows the folders mounted into the container.
 */
export function FolderPicker({ initialPath, browse, onDone }: {
  initialPath?: string
  browse: (folderPath?: string | null) => Promise<FolderListing>
  onDone: (folderPath: string | null) => void
}) {
  const [listing, setListing] = useState<FolderListing | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  async function open(folderPath?: string | null) {
    setLoading(true)
    setError('')
    try {
      setListing(await browse(folderPath))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      if (folderPath) setListing(await browse(null).catch(() => null))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void open(initialPath?.trim() ? initialPath : null)
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onDone(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const current = listing?.path ?? null
  const atRoots = current === null

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onDone(null) }}>
      <div className="modal folder-picker" role="dialog" aria-modal="true" aria-labelledby="folder-picker-title">
        <h2 id="folder-picker-title">Selecionar pasta</h2>
        <div className="folder-picker-bar">
          <button
            className="icon-button"
            disabled={atRoots || loading}
            onClick={() => void open(listing?.parent ?? null)}
            aria-label="Voltar para a pasta anterior"
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <code className="folder-picker-path">{current ?? 'Pastas do servidor'}</code>
        </div>
        {error && <p className="folder-picker-error" role="alert">{error}</p>}
        <ul className="folder-picker-list" aria-busy={loading}>
          {listing?.entries.map((entry) => (
            <li key={entry.path}>
              <button className="folder-picker-item" onClick={() => void open(entry.path)} disabled={loading}>
                {atRoots ? <HardDrive size={15} aria-hidden="true" /> : <Folder size={15} aria-hidden="true" />}
                <span>{entry.name}</span>
              </button>
            </li>
          ))}
          {listing && listing.entries.length === 0 && <li className="folder-picker-empty">Nenhuma subpasta aqui.</li>}
        </ul>
        <div className="modal-actions">
          <button className="button" onClick={() => onDone(null)}>Cancelar</button>
          <button className="button button-primary" disabled={atRoots || loading} onClick={() => onDone(current)}>
            Usar esta pasta
          </button>
        </div>
      </div>
    </div>
  )
}
