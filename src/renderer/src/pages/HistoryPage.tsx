import type { ExecutionHistoryEntry, ExecutionProgress } from '../../../shared/types'
import { Alert, ProgressBar } from '../components/ui'
import { History, RefreshCw } from 'lucide-react'
import { EmptyPane, InfoBar, PageHeader } from '../components/Shell'
import { executionStatusLabels, executionStatusTone, formatBytes, formatDateTime } from '../lib/format'

interface HistoryPageProps {
  entries: ExecutionHistoryEntry[]
  busy: boolean
  error: string
  executionError: string
  executionBusy: boolean
  rollbackBusy: boolean
  resumingRunId: string | null
  progress: ExecutionProgress | null
  onRefresh: () => void
  onResume: (entry: ExecutionHistoryEntry) => void
  onRollback: (entry: ExecutionHistoryEntry) => void
  onCancelResume: (runId: string) => void
  onDismissError: () => void
  onDismissExecutionError: () => void
}

export function HistoryPage(props: HistoryPageProps) {
  const { entries, busy, progress } = props
  const actionsDisabled = props.executionBusy || props.rollbackBusy
  return (
    <div className="page">
      <PageHeader title="Histórico" meta={`${entries.length} execução(ões) registradas neste computador`}>
        <button className="button button-ghost" onClick={props.onRefresh} disabled={busy}><RefreshCw size={15} className={busy ? 'spin' : undefined} aria-hidden="true" /> {busy ? 'Atualizando…' : 'Atualizar'}</button>
      </PageHeader>

      {props.error && <Alert tone="error" onClose={props.onDismissError}>{props.error}</Alert>}
      {props.executionError && <Alert tone="error" onClose={props.onDismissExecutionError}>{props.executionError}</Alert>}
      {props.executionBusy && props.resumingRunId && (
        <InfoBar tone="info" action={<button className="button button-small button-danger" onClick={() => props.onCancelResume(props.resumingRunId!)}>Cancelar</button>}>
          <b>Retomando {props.resumingRunId.slice(0, 8)}</b> — {progress?.message ?? 'revalidando os arquivos…'}
          {progress && <> ({progress.completedFiles}/{progress.totalFiles}, {formatBytes(progress.bytesCopied)} de {formatBytes(progress.totalBytes)})</>}
        </InfoBar>
      )}

      {entries.length === 0 ? (
        <div className="page-center"><EmptyPane icon={<History size={24} aria-hidden="true" />} title={busy ? 'Carregando…' : 'Nenhuma cópia feita ainda'}>{busy ? undefined : 'Cada execução fica registrada aqui, com opção de retomar ou reverter.'}</EmptyPane></div>
      ) : (
        <section className="list-card">
          <div className="table-scroll">
            <table className="list history-list">
              <colgroup><col className="col-date" /><col className="col-name" /><col className="col-progress" /><col className="col-size" /><col className="col-state" /><col className="col-actions" /></colgroup>
              <thead><tr><th>Data</th><th>Origem → destino</th><th>Arquivos</th><th className="num">Copiado</th><th>Estado</th><th /></tr></thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.runId} className="no-select">
                    <td className="num" title={`Execução ${entry.runId}`}>{formatDateTime(entry.createdAt)}</td>
                    <td>
                      <div className="cell-stack" title={`${entry.sourcePath}\n→ ${entry.destinationPath}`}>
                        <span>{entry.sourcePath}</span>
                        <span className="dim">→ {entry.destinationPath}</span>
                        {entry.errors.length > 0 && entry.status !== 'completed' && <span className="error-text">{entry.errors.slice(-1)[0]}</span>}
                      </div>
                    </td>
                    <td>
                      <div className="cell-stack">
                        <span className="num">{entry.completedFiles}/{entry.totalFiles}{entry.rolledBackFiles > 0 ? ` · ${entry.rolledBackFiles} revertido(s)` : ''}</span>
                        {entry.totalFiles > 0 && entry.completedFiles < entry.totalFiles && <ProgressBar done={entry.completedFiles} total={entry.totalFiles} label={`Arquivos verificados na execução ${entry.runId.slice(0, 8)}`} />}
                      </div>
                    </td>
                    <td className="num">{formatBytes(entry.copiedBytes)}</td>
                    <td><span className={`state state-${stateTone(executionStatusTone(entry.status))}`}>{executionStatusLabels[entry.status]}</span><span className="dim"> · {entry.mode === 'move' ? 'movido' : 'copiado'}</span>{entry.attempts > 1 && <span className="dim"> · {entry.attempts} tentativas</span>}</td>
                    <td className="row-actions">
                      {entry.resumable && <button className="button button-small" onClick={() => props.onResume(entry)} disabled={actionsDisabled}>Retomar</button>}
                      {entry.rollbackAvailable && <button className="button button-small" onClick={() => props.onRollback(entry)} disabled={actionsDisabled}>Reverter</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

    </div>
  )
}

function stateTone(tone: ReturnType<typeof executionStatusTone>): string {
  return tone === 'ready' ? 'ok' : tone === 'conflict' ? 'error' : tone === 'review' ? 'warn' : 'info'
}
