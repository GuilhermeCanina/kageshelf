import { useMemo, type KeyboardEvent } from 'react'
import { Search } from 'lucide-react'
import type { PreviewRow, ScanResult } from '../../../shared/types'
import { episodeCode } from '../lib/format'
import { RowStatusBadge } from './ui'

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

  const filters: Array<[PreviewFilter, string]> = [['all', 'Todos'], ['review', 'Revisar'], ['conflict', 'Conflitos'], ['identified', 'Prontos'], ['excluded', 'Ignorados']]

  return (
    <section className="list-pane">
      <div className="list-toolbar">
        <div className="segmented" role="group" aria-label="Filtrar arquivos">
          {filters.map(([key, label]) => (
            <button key={key} className={filter === key ? 'segmented-active' : ''} aria-pressed={filter === key} onClick={() => onFilterChange(key)} disabled={key !== 'all' && filterCounts[key] === 0 && filter !== key}>
              {label} <span className="count">{filterCounts[key]}</span>
            </button>
          ))}
        </div>
        <div className="search-field"><Search size={13} strokeWidth={2} aria-hidden="true" /><input type="search" aria-label="Buscar arquivos" placeholder="Buscar" value={search} onChange={(event) => onSearchChange(event.target.value)} /></div>
      </div>
      <div className="table-scroll">
        <table className="list">
          <colgroup><col className="col-name" /><col className="col-name" /><col className="col-ep" /><col className="col-state" /></colgroup>
          <thead><tr><th>Arquivo original</th><th>Novo nome</th><th>Ep.</th><th>Estado</th></tr></thead>
          <tbody>
            {rows.map((row, index) => {
              const code = episodeCode(row)
              const folder = row.relativePath === row.originalName ? '' : row.relativePath.slice(0, row.relativePath.length - row.originalName.length)
              return (
                <tr key={row.id} className={`${selectedId === row.id ? 'selected' : ''} ${row.status === 'excluded' ? 'excluded' : ''}`} tabIndex={0} aria-selected={selectedId === row.id} onClick={() => onSelect(row)} onKeyDown={(event) => onRowKeyDown(event, index)}>
                  <td title={row.relativePath}>{folder && <span className="dim">{folder}</span>}{row.originalName}</td>
                  <td title={row.outputRelativePath ?? row.note}>{row.outputRelativePath ?? <span className="dim">{row.status === 'excluded' ? 'não será copiado' : '—'}</span>}</td>
                  <td className="num">{code ?? <span className="dim">—</span>}</td>
                  <td title={row.note}><RowStatusBadge row={row} /></td>
                </tr>
              )
            })}
            {rows.length === 0 && <tr className="no-rows"><td colSpan={4}>Nenhum arquivo corresponde ao filtro.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  )
}
