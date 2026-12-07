import { useMemo, useState } from 'react'
import { ArrowRight, Check, ChevronDown, ExternalLink, FileText, Folder, Layers } from 'lucide-react'
import type { AniListAnime } from '../../../shared/anilistTypes'
import type { ScanResult } from '../../../shared/types'
import { formatAniListValue } from '../lib/format'
import { ShelfArt } from './ShelfArt'

function CoverPlaceholder() {
  return <div className="cover-placeholder" aria-hidden="true"><ShelfArt compact /></div>
}

export function SeriesCard({ result, anime }: { result: ScanResult; anime: AniListAnime | null }) {
  const cover = anime?.coverImage.extraLarge ?? anime?.coverImage.large ?? null
  const title = anime?.title.romaji ?? anime?.title.english ?? result.seriesName
  return (
    <section className="side-card series-card">
      <div className="series-cover">
        {cover ? <img src={cover} alt={`Capa de ${title}`} onError={(event) => { event.currentTarget.style.display = 'none' }} /> : <CoverPlaceholder />}
      </div>
      <div className="series-info">
        <div className="eyebrow">{anime ? 'ANILIST ASSOCIADO' : 'SÉRIE ANALISADA'}</div>
        <h3>{title}</h3>
        {anime ? (
          <>
            <p>{anime.startDate?.year ?? anime.seasonYear ?? 'Ano desconhecido'} · {anime.episodes == null ? 'Episódios não informados' : `${anime.episodes} episódios`}</p>
            <div className="series-chip">{formatAniListValue(anime.format)} · AniList #{anime.id}</div>
          </>
        ) : <><p>{result.videoCount} vídeos · {result.subtitleCount} legendas</p><div className="series-chip">Metadados não associados</div></>}
      </div>
    </section>
  )
}

interface AniListPanelProps {
  query: string
  results: AniListAnime[]
  selected: AniListAnime | null
  busy: boolean
  disabled: boolean
  canAssociate: boolean
  error: string
  notice: string
  episodeCount: number
  onQueryChange: (value: string) => void
  onSearch: () => void
  onChoose: (anime: AniListAnime) => void
  onClear: () => void
  onOpenPage: (animeId: number) => void
}

export function AniListPanel(props: AniListPanelProps) {
  const { results, busy, disabled } = props
  return (
    <section className="side-card anilist-card">
      <div className="side-card-title"><h3>Metadados do AniList</h3><span>CONSULTA MANUAL</span></div>
      <p className="anilist-intro">Pesquise a série e escolha o registro correto. O título e o ano escolhidos dão nome à pasta e aos arquivos.</p>
      <form className="anilist-search" onSubmit={(event) => { event.preventDefault(); props.onSearch() }}>
        <input aria-label="Pesquisar anime no AniList" value={props.query} disabled={busy || disabled} onChange={(event) => props.onQueryChange(event.target.value)} maxLength={120} placeholder="Nome romanizado do anime…" />
        <button className="button button-primary" type="submit" disabled={busy || disabled || !props.query.trim()}>{busy ? 'Buscando…' : 'Buscar'}</button>
      </form>
      {props.error && <div className="anilist-message anilist-error" role="alert">{props.error}</div>}
      {props.notice && !props.error && <div className="anilist-message" role="status">{props.notice}</div>}
      {props.selected && (
        <div className="anilist-selected">
          <div><strong>Registro selecionado</strong><span>Associação salva para esta pasta. Ela muda os nomes propostos, mas não valida cada episódio.</span></div>
          <button className="button button-secondary" type="button" disabled={busy || disabled} onClick={props.onClear}>Remover</button>
        </div>
      )}
      {results.length > 0 && (
        <div className="anilist-results" aria-label="Resultados do AniList">
          {results.map((anime) => {
            const title = anime.title.romaji ?? anime.title.english ?? anime.title.userPreferred ?? `AniList #${anime.id}`
            const year = anime.startDate?.year ?? anime.seasonYear
            const episodeMismatch = anime.episodes != null && props.episodeCount > 0 && anime.episodes < props.episodeCount
            return (
              <article className="anilist-result" key={anime.id}>
                {anime.coverImage.large || anime.coverImage.extraLarge ? <img src={anime.coverImage.large ?? anime.coverImage.extraLarge ?? ''} alt="" onError={(event) => { event.currentTarget.style.display = 'none' }} /> : <div className="anilist-no-cover"><Layers size={16} aria-hidden="true" /></div>}
                <div className="anilist-result-content">
                  <strong>{title}</strong>
                  {anime.title.english && anime.title.english !== title && <span className="anilist-alt-title">{anime.title.english}</span>}
                  <span className="anilist-meta">{year ?? 'Ano ?'} · {anime.episodes == null ? 'Episódios ?' : `${anime.episodes} ep.`} · {formatAniListValue(anime.format)}</span>
                  {episodeMismatch && <span className="anilist-warning">A pasta tem {props.episodeCount} episódios identificados; este registro lista {anime.episodes}.</span>}
                  {anime.title.native && <span className="anilist-native">{anime.title.native}</span>}
                  <div className="anilist-result-actions">
                    <a href={anime.siteUrl ?? `https://anilist.co/anime/${anime.id}`} target="_blank" rel="noreferrer" onClick={(event) => { event.preventDefault(); props.onOpenPage(anime.id) }}>Ver no AniList <ExternalLink size={12} aria-hidden="true" /></a>
                    <button className="button button-secondary" type="button" disabled={busy || disabled || !props.canAssociate} onClick={() => props.onChoose(anime)}>{busy ? 'Salvando…' : 'Associar'}</button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
      <p className="anilist-footnote">Os dados são públicos e consultados sob demanda. A associação é salva localmente e altera apenas a prévia.</p>
    </section>
  )
}

const TREE_PREVIEW_LIMIT = 12

export function DestinationTree({ result }: { result: ScanResult }) {
  const [expanded, setExpanded] = useState(false)
  const groups = useMemo(() => {
    const bySeason = new Map<string, string[]>()
    for (const row of result.rows) {
      if (!row.outputRelativePath) continue
      const segments = row.outputRelativePath.replace(/\\/g, '/').split('/')
      const folder = segments.length > 1 ? segments[0] : 'Raiz da biblioteca'
      const fileName = segments.length > 1 ? segments.slice(1).join('/') : segments[0]
      const items = bySeason.get(folder) ?? []
      if (!items.includes(fileName)) items.push(fileName)
      bySeason.set(folder, items)
    }
    return [...bySeason.entries()]
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([folder, items]) => ({ folder, items: items.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) }))
  }, [result])

  const total = groups.reduce((sum, group) => sum + group.items.length, 0)
  let remaining = expanded ? Number.POSITIVE_INFINITY : TREE_PREVIEW_LIMIT
  const visible = groups.map((group) => {
    const items = group.items.slice(0, remaining)
    remaining = Math.max(0, remaining - items.length)
    return { ...group, items }
  }).filter((group) => group.items.length > 0)

  return (
    <section className="side-card tree-card">
      <div className="side-card-title"><h3>Estrutura de destino</h3><span>{total} ARQUIVO(S)</span></div>
      <div className="tree-root"><ChevronDown size={12} strokeWidth={1.8} aria-hidden="true" /><span className="tree-folder"><Folder size={14} strokeWidth={1.8} aria-hidden="true" /></span><strong>{result.destinationFolderName}</strong></div>
      {visible.length > 0 ? (
        <div className={`tree-children ${expanded ? 'tree-expanded' : ''}`}>
          {visible.map((group) => (
            <div className="tree-group" key={group.folder}>
              <div className="tree-season"><Folder size={13} strokeWidth={1.8} aria-hidden="true" />{group.folder}</div>
              {group.items.map((item) => <div className="tree-file" key={`${group.folder}/${item}`}><FileText size={11} strokeWidth={1.8} aria-hidden="true" /><span>{item}</span></div>)}
            </div>
          ))}
          {total > TREE_PREVIEW_LIMIT && <button className="tree-more" onClick={() => setExpanded(!expanded)}>{expanded ? 'Mostrar menos' : `+ ${total - TREE_PREVIEW_LIMIT} arquivo(s)`}</button>}
        </div>
      ) : <div className="tree-empty">Ainda não há nomes prontos para mostrar.</div>}
    </section>
  )
}

export function ReviewQueueCard({ pendingCount, onStart }: { pendingCount: number; onStart: () => void }) {
  if (pendingCount === 0) {
    return (
      <section className="side-card review-queue review-queue-done">
        <div className="side-card-title"><h3>Tudo identificado</h3><span>PRONTO</span></div>
        <p>Nenhum arquivo precisa de revisão. Gere o plano para conferir os destinos antes de copiar.</p>
        <div className="rules-list"><div><span className="rule-check"><Check size={11} strokeWidth={2} aria-hidden="true" /></span><span>Origem nunca é alterada</span></div><div><span className="rule-check"><Check size={11} strokeWidth={2} aria-hidden="true" /></span><span>Conflitos bloqueiam a aprovação</span></div><div><span className="rule-check"><Check size={11} strokeWidth={2} aria-hidden="true" /></span><span>Cópia verificada por SHA-256</span></div></div>
      </section>
    )
  }
  return (
    <section className="side-card review-queue">
      <div className="side-card-title"><h3>Revisão pendente</h3><span>{pendingCount} ARQUIVO(S)</span></div>
      <p>Esses arquivos impedem a aprovação do plano. Corrija o episódio, classifique como especial/filme ou ignore o arquivo.</p>
      <button className="button button-primary" onClick={onStart}>Começar revisão <ArrowRight size={14} aria-hidden="true" /></button>
    </section>
  )
}
