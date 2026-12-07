import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import type { ContentKind, PreviewRow } from '../../../shared/types'
import { formatBytes } from '../lib/format'
import { confidenceLabel } from './ui'

export interface CorrectionDraft {
  kind: ContentKind
  season: number | null
  episode: number | null
}

/** Validates the form values; returns an error message or the normalized draft. */
export function parseCorrectionDraft(kind: ContentKind, seasonText: string, episodeText: string): CorrectionDraft | string {
  if (kind === 'movie' || kind === 'excluded') return { kind, season: null, episode: null }
  const episode = Number(episodeText)
  if (!episodeText.trim() || !Number.isInteger(episode) || episode < 1 || episode > 999) return 'Informe um episódio válido entre 1 e 999.'
  if (kind === 'special') return { kind, season: 0, episode }
  const season = Number(seasonText)
  if (!seasonText.trim() || !Number.isInteger(season) || season < 1 || season > 99) return 'Informe uma temporada válida entre 1 e 99.'
  return { kind, season, episode }
}

interface CorrectionPanelProps {
  row: PreviewRow
  busy: boolean
  disabled: boolean
  error: string
  pendingCount: number
  onSave: (draft: CorrectionDraft) => void
  onRemove: () => void
  onNextPending: () => void
  onClose: () => void
  onError: (message: string) => void
}

export function CorrectionPanel({ row, busy, disabled, error, pendingCount, onSave, onRemove, onNextPending, onClose, onError }: CorrectionPanelProps) {
  const [kind, setKind] = useState<ContentKind>(row.contentKind)
  const [season, setSeason] = useState(row.season && row.season > 0 ? String(row.season) : '1')
  const [episode, setEpisode] = useState(row.episode === null ? '' : String(row.episode))
  const episodeInput = useRef<HTMLInputElement>(null)

  // Jump straight to the episode number when a row that needs it is opened.
  useEffect(() => {
    if (row.episode === null && (row.contentKind === 'episode' || row.contentKind === 'special')) episodeInput.current?.focus({ preventScroll: true })
  }, [row.id, row.episode, row.contentKind])

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const draft = parseCorrectionDraft(kind, season, episode)
    if (typeof draft === 'string') onError(draft)
    else onSave(draft)
  }

  const controlsDisabled = busy || disabled
  return (
    <section className="pane-section" aria-label="Arquivo selecionado">
      <div className="section-head">
        <h3>Arquivo</h3>
        <button className="icon-button" onClick={onClose} aria-label="Fechar"><X size={14} aria-hidden="true" /></button>
      </div>
      <p className="file-title">{row.originalName}</p>
      <dl className="props">
        {row.relativePath !== row.originalName && <><dt>Pasta</dt><dd>{row.relativePath.slice(0, row.relativePath.length - row.originalName.length - 1)}</dd></>}
        <dt>Tamanho</dt><dd>{formatBytes(row.sizeBytes)}</dd>
        <dt>Detecção</dt><dd>{row.method}</dd>
        <dt>Confiança</dt><dd>{confidenceLabel(row)}</dd>
        <dt>Estado</dt><dd>{row.manuallyCorrected ? (row.status === 'excluded' ? 'Ignorado manualmente' : 'Corrigido manualmente') : row.statusLabel}</dd>
        {row.outputRelativePath && <><dt>Destino</dt><dd className="path">{row.outputRelativePath}</dd></>}
      </dl>
      {row.status !== 'identified' && row.note && <p className="note">{row.note}</p>}

      <form className="correction" onSubmit={submit}>
        <div className="form-row">
          <label htmlFor="contentKind">Tipo</label>
          <select id="contentKind" value={kind} disabled={controlsDisabled} onChange={(event) => {
            const next = event.target.value as ContentKind
            setKind(next)
            if (next === 'episode' && season === '0') setSeason('1')
          }}>
            <option value="episode">Episódio</option>
            <option value="special">Especial (Season 00)</option>
            <option value="movie">Filme</option>
            <option value="excluded">Ignorar (não copiar)</option>
          </select>
        </div>
        {kind === 'episode' && (
          <div className="form-row form-row-pair">
            <label htmlFor="episodeSeason">Temporada</label>
            <input id="episodeSeason" type="number" disabled={controlsDisabled} min="1" max="99" step="1" value={season} onChange={(event) => setSeason(event.target.value)} required />
            <label htmlFor="episodeNumber">Episódio</label>
            <input id="episodeNumber" ref={episodeInput} type="number" disabled={controlsDisabled} min="1" max="999" step="1" value={episode} onChange={(event) => setEpisode(event.target.value)} required />
          </div>
        )}
        {kind === 'special' && (
          <div className="form-row">
            <label htmlFor="specialNumber">Número</label>
            <input id="specialNumber" ref={episodeInput} type="number" disabled={controlsDisabled} min="1" max="999" step="1" value={episode} onChange={(event) => setEpisode(event.target.value)} required />
          </div>
        )}
        {kind === 'movie' && <p className="hint">Vai para a raiz da biblioteca, sem pasta Season.</p>}
        {kind === 'excluded' && <p className="hint">O arquivo e as legendas pareadas ficam fora do plano.</p>}
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="form-actions">
          {row.manuallyCorrected && <button className="button" type="button" disabled={controlsDisabled} onClick={onRemove}>Desfazer correção</button>}
          <button className="button button-primary" type="submit" disabled={controlsDisabled}>{busy ? 'Salvando…' : 'Aplicar'}</button>
        </div>
      </form>
      {pendingCount > 0 && (
        <div className="next-pending">
          <span>{pendingCount} pendente(s)</span>
          <button className="button" type="button" onClick={onNextPending} disabled={busy}>Próximo pendente</button>
        </div>
      )}
    </section>
  )
}
