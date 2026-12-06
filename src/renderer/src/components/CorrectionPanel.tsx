import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Check, X } from 'lucide-react'
import type { ContentKind, PreviewRow } from '../../../shared/types'
import { formatBytes } from '../lib/format'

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
    <section className="side-card detail-card correction-card" aria-label="Revisão do episódio">
      <div className="side-card-title">
        <h3>Revisão do episódio</h3>
        <button className="icon-button" onClick={onClose} aria-label="Fechar revisão"><X size={14} aria-hidden="true" /></button>
      </div>
      <div className="detail-content">
        <strong>{row.originalName}</strong>
        <p>{row.note}</p>
        <div className="detail-line"><span>Tamanho</span><b>{formatBytes(row.sizeBytes)}</b></div>
        <div className="detail-line"><span>Método</span><b>{row.method}</b></div>
        <div className="detail-line"><span>Estado</span><b>{row.manuallyCorrected ? (row.status === 'excluded' ? 'Ignorado manualmente' : 'Correção manual') : row.statusLabel}</b></div>
      </div>
      <form className="correction-form" onSubmit={submit}>
        <label htmlFor="contentKind">Tipo de conteúdo</label>
        <select id="contentKind" value={kind} disabled={controlsDisabled} onChange={(event) => {
          const next = event.target.value as ContentKind
          setKind(next)
          if (next === 'episode' && season === '0') setSeason('1')
        }}>
          <option value="episode">Episódio de temporada</option>
          <option value="special">Especial (Season 00)</option>
          <option value="movie">Filme</option>
          <option value="excluded">Ignorar arquivo (não copiar)</option>
        </select>
        {kind === 'episode' && (
          <div className="correction-input-grid">
            <div><label htmlFor="episodeSeason">Temporada</label><input id="episodeSeason" type="number" disabled={controlsDisabled} min="1" max="99" step="1" value={season} onChange={(event) => setSeason(event.target.value)} required /></div>
            <div><label htmlFor="episodeNumber">Episódio</label><input id="episodeNumber" ref={episodeInput} type="number" disabled={controlsDisabled} min="1" max="999" step="1" value={episode} onChange={(event) => setEpisode(event.target.value)} required /></div>
          </div>
        )}
        {kind === 'special' && (
          <div className="correction-input-grid">
            <div><label>Temporada</label><div className="fixed-season">Season 00</div></div>
            <div><label htmlFor="specialNumber">Número do especial</label><input id="specialNumber" ref={episodeInput} type="number" disabled={controlsDisabled} min="1" max="999" step="1" value={episode} onChange={(event) => setEpisode(event.target.value)} required /></div>
          </div>
        )}
        {kind === 'movie' && <p className="correction-help">O filme será proposto na raiz da biblioteca, sem pasta Season.</p>}
        {kind === 'excluded' && <p className="correction-help">O arquivo e as legendas pareadas ficam fora do plano. Útil para aberturas sem créditos, prévias e cópias duplicadas.</p>}
        {error && <div className="anilist-message anilist-error" role="alert">{error}</div>}
        <button className="button button-primary correction-save" type="submit" disabled={controlsDisabled}><Check size={14} aria-hidden="true" /> {busy ? 'Salvando…' : kind === 'excluded' ? 'Ignorar arquivo' : 'Salvar correção'}</button>
        {row.manuallyCorrected && <button className="button button-secondary correction-reset" type="button" disabled={controlsDisabled} onClick={onRemove}>Restaurar identificação automática</button>}
      </form>
      {row.outputRelativePath && <div className="detail-proposed"><small>CAMINHO PROPOSTO</small><code>{row.outputRelativePath}</code></div>}
      <div className="correction-next">
        <span>{pendingCount === 0 ? 'Nenhum arquivo pendente de revisão.' : `${pendingCount} arquivo(s) ainda precisam de revisão.`}</span>
        <button className="button button-secondary" type="button" onClick={onNextPending} disabled={pendingCount === 0 || busy}>Próximo pendente <ArrowRight size={14} aria-hidden="true" /></button>
      </div>
    </section>
  )
}
