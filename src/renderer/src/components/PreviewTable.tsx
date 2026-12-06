import { useMemo, type KeyboardEvent } from 'react'
import { FileText, Search } from 'lucide-react'
import type { PreviewRow, ScanResult } from '../../../shared/types'
import { episodeCode } from '../lib/format'
import { ConfidenceBadge, RowStatusBadge } from './ui'

export type PreviewFilter = 'all' | 'identified' | 'review' | 'conflict' | 'excluded'

export function rowNeedsReview(row: PreviewRow): boolean {
  return row.status !== 'identified' && row.status !== 'excluded'
}

function matchesFilter(row: PreviewRow, filter: PreviewFilter): boolean {
  switch (filter) {
    case 'all': return true
    case 'identified': return row.status === 'identified'
    case 'review': return rowNeedsReview(row)
    case 'conflict': return row.status === 'conflict'
    case 'excluded': return row.status === 'excluded'
  }
}

export function filterPreviewRows(rows: PreviewRow[], search: string, filter: PreviewFilter): PreviewRow[] {
  const needle = search.trim().toLocaleLowerCase('pt-BR')
  return rows.filter((row) => matchesFilter(row, filter) && (!needle
    || row.originalName.toLocaleLowerCase('pt-BR').includes(needle)
    || (row.outputRelativePath ?? '').toLocaleLowerCase('pt-BR').includes(needle)))
}

interface PreviewTableProps {
  result: ScanResult
  rows: PreviewRow[]
  selectedId: string | null
  search: string
  filter: PreviewFilter
  onSearchChange: (value: string) => void
  onFilterChange: (value: PreviewFilter) => void
  onSelect: (row: PreviewRow) => void
}

export function PreviewTable({ result, rows, selectedId, search, filter, onSearchChange, onFilterChange, onSelect }: PreviewTableProps) {
  const filterCounts = useMemo(() => {
    const counts: Record<PreviewFilter, number> = { all: 0, identified: 0, review: 0, conflict: 0, excluded: 0 }
    for (const row of result.rows) for (const key of Object.keys(counts) as PreviewFilter[]) if (matchesFilter(row, key)) counts[key] += 1
    return counts
  }, [result.rows])

  function onRowKeyDown(event: KeyboardEvent<HTMLTableRowElement>, index: number): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(rows[index])
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const nextIndex = event.key === 'ArrowDown' ? Math.min(rows.length - 1, index + 1) : Math.max(0, index - 1)
    const next = event.currentTarget.parentElement?.children[nextIndex] as HTMLElement | undefined
    next?.focus()
    onSelect(rows[nextIndex])
  }

  return (
    <section className="table-card">
      <div className="card-heading table-heading">
        <div><h2>Arquivos detectados</h2><p>Clique em um arquivo (ou use ↑/↓) para revisar. Nada é alterado aqui.</p></div>
        <div className="table-tools">
          <div className="search-box"><Search size={15} strokeWidth={1.8} aria-hidden="true" /><input aria-label="Buscar arquivos" placeholder="Buscar arquivos…" value={search} onChange={(event) => onSearchChange(event.target.value)} /></div>
          <select aria-label="Filtrar arquivos" value={filter} onChange={(event) => onFilterChange(event.target.value as PreviewFilter)}>
            <option value="all">Todos ({filterCounts.all})</option>
            <option value="identified">Identificados ({filterCounts.identified})</option>
            <option value="review">Precisam de revisão ({filterCounts.review})</option>
            <option value="conflict">Conflitos ({filterCounts.conflict})</option>
            <option value="excluded">Ignorados ({filterCounts.excluded})</option>
          </select>
        </div>
      </div>
      <div className="table-scroll">
        <table>
          <thead><tr><th>Arquivo original</th><th>Episódio · confiança</th><th>Nome proposto</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((row, index) => {
              const code = episodeCode(row)
              return (
                <tr key={row.id} className={`${selectedId === row.id ? 'selected-row' : ''} ${row.status === 'excluded' ? 'excluded-row' : ''}`} tabIndex={0} aria-selected={selectedId === row.id} onClick={() => onSelect(row)} onKeyDown={(event) => onRowKeyDown(event, index)} title={row.note}>
                  <td><div className="file-name"><span className="file-type"><FileText size={13} strokeWidth={1.8} aria-hidden="true" /></span><div><strong>{row.originalName}</strong><small>{row.relativePath === row.originalName ? 'Pasta raiz' : row.relativePath}</small></div></div></td>
                  <td><div className="episode-cell">{code ? <span className="episode-number">{code}</span> : <span className="muted">—</span>}<ConfidenceBadge row={row} /></div></td>
                  <td><span className="proposed-name" title={row.outputRelativePath ?? row.note}>{row.outputRelativePath ?? (row.status === 'excluded' ? 'Fora do plano' : 'Precisa de revisão')}</span></td>
                  <td><RowStatusBadge row={row} /></td>
                </tr>
              )
            })}
            {rows.length === 0 && <tr><td colSpan={4} className="no-results">Nenhum arquivo corresponde ao filtro.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="table-footer"><span>Exibindo <strong>{rows.length}</strong> de <strong>{result.rows.length}</strong> vídeos</span><span>Varredura em {result.scanDurationMs} ms</span></div>
    </section>
  )
}
