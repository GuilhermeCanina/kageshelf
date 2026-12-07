import type { ExecutionHistoryEntry, PlanItemStatus, PreviewRow } from '../../../shared/types'

export const APP_VERSION = __APP_VERSION__

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  return `${value.toFixed(1)} ${units[index]}`
}

export function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export function percent(done: number, total: number): number {
  return total > 0 ? Math.min(100, Math.max(0, (done / total) * 100)) : 0
}

export function episodeCode(row: Pick<PreviewRow, 'contentKind' | 'season' | 'episode'>): string | null {
  if (row.contentKind === 'movie') return 'Filme'
  if (row.contentKind === 'excluded') return 'Ignorado'
  if (row.episode === null) return null
  const season = row.contentKind === 'special' ? 0 : row.season ?? 1
  return `S${String(season).padStart(2, '0')}E${String(row.episode).padStart(2, '0')}`
}

export function formatAniListValue(value: string | null): string {
  if (!value) return 'Não informado'
  // Short codes such as TV, OVA and ONA read better as acronyms.
  if (/^[A-Z]{2,3}$/.test(value)) return value
  const spaced = value.replace(/_/g, ' ').toLocaleLowerCase('pt-BR')
  return spaced.charAt(0).toLocaleUpperCase('pt-BR') + spaced.slice(1)
}

export const executionStatusLabels: Record<ExecutionHistoryEntry['status'], string> = {
  completed: 'Concluída',
  cancelled: 'Cancelada',
  failed: 'Falhou',
  interrupted: 'Interrompida',
  running: 'Em andamento',
  'rolled-back': 'Revertida',
  'partially-rolled-back': 'Reversão parcial'
}

export function executionStatusTone(status: ExecutionHistoryEntry['status']): PlanItemStatus {
  if (status === 'completed') return 'ready'
  if (status === 'failed' || status === 'interrupted') return 'conflict'
  if (status === 'cancelled' || status === 'running') return 'review'
  return 'pending'
}

export const planStatusLabels: Record<PlanItemStatus, string> = {
  ready: 'Pronto',
  review: 'Revisão',
  conflict: 'Conflito',
  pending: 'Pendente'
}
