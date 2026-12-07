import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react'
import type { AniListAnime } from '../../../shared/anilistTypes'
import type { ScanResult } from '../../../shared/types'
import { formatAniListValue, formatBytes } from '../lib/format'

export function SeriesSection({ result, anime }: { result: ScanResult; anime: AniListAnime | null }) {
  const cover = anime?.coverImage.large ?? anime?.coverImage.extraLarge ?? null
  const title = anime?.title.romaji ?? anime?.title.english ?? result.seriesName
  return (
    <section className="pane-section series">
      <div className="section-head"><h3>Série</h3></div>
      <div className="series-row">
        {cover && <img className="series-cover" src={cover} alt="" onError={(event) => { event.currentTarget.style.display = 'none' }} />}
        <div>
          <p className="file-title">{title}</p>
          <dl className="props">
            {anime ? (
              <>
                <dt>Ano</dt><dd>{anime.startDate?.year ?? anime.seasonYear ?? '—'}</dd>
                <dt>Episódios</dt><dd>{anime.episodes ?? '—'}</dd>
                <dt>Formato</dt><dd>{formatAniListValue(anime.format)}</dd>
                <dt>AniList</dt><dd>#{anime.id}</dd>
              </>
            ) : (
              <>
                <dt>Vídeos</dt><dd>{result.videoCount}</dd>
                <dt>Legendas</dt><dd>{result.subtitleCount}</dd>
                <dt>Tamanho</dt><dd>{formatBytes(result.totalVideoBytes)}</dd>
                <dt>AniList</dt><dd>não associado</dd>
              </>
            )}
          </dl>
        </div>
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
    <section className="pane-section">
      <div className="section-head"><h3>AniList</h3></div>
      <form className="inline-form" onSubmit={(event) => { event.preventDefault(); props.onSearch() }}>
        <input type="search" aria-label="Pesquisar anime no AniList" value={props.query} disabled={busy || disabled} onChange={(event) => props.onQueryChange(event.target.value)} maxLength={120} placeholder="Nome do anime" />
        <button className="button" type="submit" disabled={busy || disabled || !props.query.trim()}>{busy ? 'Buscando…' : 'Buscar'}</button>
      </form>
      {props.error && <p className="field-error" role="alert">{props.error}</p>}
      {props.notice && !props.error && <p className="hint" role="status">{props.notice}</p>}
      {props.selected && (
        <div className="anilist-linked">
          <span>Associado a <b>{props.selected.title.romaji ?? props.selected.title.english ?? `#${props.selected.id}`}</b></span>
          <button className="link-button" type="button" disabled={busy || disabled} onClick={props.onClear}>Remover</button>
        </div>
      )}
      {results.length > 0 && (
        <ul className="anilist-results" aria-label="Resultados do AniList">
          {results.map((anime) => {
            const title = anime.title.romaji ?? anime.title.english ?? anime.title.userPreferred ?? `AniList #${anime.id}`
            const year = anime.startDate?.year ?? anime.seasonYear
            const episodeMismatch = anime.episodes != null && props.episodeCount > 0 && anime.episodes < props.episodeCount
            const image = anime.coverImage.large ?? anime.coverImage.extraLarge
            return (
              <li key={anime.id}>
                {image ? <img src={image} alt="" onError={(event) => { event.currentTarget.style.visibility = 'hidden' }} /> : <span className="no-cover" />}
                <div className="anilist-result-text">
                  <b>{title}</b>
                  {anime.title.english && anime.title.english !== title && <span>{anime.title.english}</span>}
                  <span className="dim">{year ?? '?'} · {anime.episodes == null ? '? ep.' : `${anime.episodes} ep.`} · {formatAniListValue(anime.format)}</span>
                  {episodeMismatch && <span className="warn-text">A pasta tem {props.episodeCount} episódios; este registro lista {anime.episodes}.</span>}
                  <span className="anilist-result-actions">
                    <button className="button button-small" type="button" disabled={busy || disabled || !props.canAssociate} onClick={() => props.onChoose(anime)}>Usar este</button>
                    <a href={anime.siteUrl ?? `https://anilist.co/anime/${anime.id}`} target="_blank" rel="noreferrer" onClick={(event) => { event.preventDefault(); props.onOpenPage(anime.id) }}>Abrir <ExternalLink size={11} aria-hidden="true" /></a>
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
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
    <section className="pane-section">
      <div className="section-head"><h3>Estrutura no destino</h3><span className="dim">{total} arquivo(s)</span></div>
      {visible.length > 0 ? (
        <div className="tree">
          <div className="tree-node tree-root"><ChevronDown size={12} aria-hidden="true" />{result.destinationFolderName}</div>
          {visible.map((group) => (
            <div key={group.folder}>
              <div className="tree-node tree-folder"><ChevronDown size={12} aria-hidden="true" />{group.folder}</div>
              {group.items.map((item) => <div className="tree-node tree-file" key={`${group.folder}/${item}`}>{item}</div>)}
            </div>
          ))}
          {total > TREE_PREVIEW_LIMIT && <button className="link-button tree-more" onClick={() => setExpanded(!expanded)}>{expanded ? 'Mostrar menos' : <>Mais {total - TREE_PREVIEW_LIMIT} <ChevronRight size={11} aria-hidden="true" /></>}</button>}
        </div>
      ) : <p className="hint">Nenhum nome pronto ainda.</p>}
    </section>
  )
}
