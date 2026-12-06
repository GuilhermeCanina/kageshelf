import { ArrowRight, History, RefreshCw } from 'lucide-react'
import type { ExecutionHistoryEntry, ExecutionProgress } from '../../../shared/types'
import { Alert, ProgressBar } from '../components/ui'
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
  onGoHome: () => void
}

export function HistoryPage(props: HistoryPageProps) {
  const { entries, busy, progress } = props
  return (
    <section className="page-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow">HISTÓRICO LOCAL</div>
          <h1>Execuções</h1>
          <p>Operações salvas localmente. Execuções interrompidas podem ser retomadas após revalidar origem e destino.</p>
        </div>
        <button className="button button-secondary" onClick={props.onRefresh} disabled={busy}>
          <RefreshCw size={14} className={busy ? 'spin-icon' : undefined} aria-hidden="true" /> {busy ? 'Atualizando…' : 'Atualizar'}
        </button>
      </div>

      {props.error && <Alert tone="error" onClose={props.onDismissError}>{props.error}</Alert>}
      {props.executionError && <Alert tone="error" onClose={props.onDismissExecutionError}>{props.executionError}</Alert>}

      {props.executionBusy && props.resumingRunId && (
        <section className="execution-card">
          <strong>Retomando execução {props.resumingRunId.slice(0, 8)}</strong>
          <p>{progress?.message ?? 'Revalidando os arquivos…'}</p>
          {progress && (
            <>
              <ProgressBar done={progress.bytesCopied} total={progress.totalBytes} label="Progresso da retomada" />
              <small>{progress.completedFiles}/{progress.totalFiles} arquivo(s) · {formatBytes(progress.bytesCopied)} / {formatBytes(progress.totalBytes)}</small>
              <button className="button button-danger" onClick={() => props.onCancelResume(props.resumingRunId!)}>Cancelar retomada</button>
            </>
          )}
        </section>
      )}

      {busy && entries.length === 0 ? (
        <div className="empty-panel"><h3>Carregando histórico…</h3></div>
      ) : entries.length === 0 ? (
        <div className="empty-panel">
          <div className="panel-symbol"><History size={23} strokeWidth={1.7} aria-hidden="true" /></div>
          <h3>Nenhuma execução registrada</h3>
          <p>As cópias, cancelamentos e falhas aparecerão aqui.</p>
          <button className="button button-secondary" onClick={props.onGoHome}>Voltar ao início</button>
        </div>
      ) : (
        <div className="execution-history-list">
          {entries.map((entry) => (
            <article className="execution-history-card" key={entry.runId}>
              <div className="history-card-top">
                <div><strong>Execução {entry.runId.slice(0, 8)}</strong><small>{formatDateTime(entry.createdAt)}</small></div>
                <span className={`plan-status plan-status-${executionStatusTone(entry.status)}`}>{executionStatusLabels[entry.status]}</span>
              </div>
              <div className="history-paths">
                <div><small>Origem</small><code>{entry.sourcePath}</code></div>
                <ArrowRight size={14} className="history-arrow" aria-hidden="true" />
                <div><small>Destino</small><code>{entry.destinationPath}</code></div>
              </div>
              {entry.totalFiles > 0 && <ProgressBar done={entry.completedFiles} total={entry.totalFiles} label={`Arquivos verificados na execução ${entry.runId.slice(0, 8)}`} />}
              <div className="history-stats">
                <span>{entry.completedFiles}/{entry.totalFiles} arquivo(s) verificados</span>
                <span>{formatBytes(entry.copiedBytes)} copiados</span>
                {entry.remainingFiles > 0 && <span>{entry.remainingFiles} pendente(s)</span>}
                {entry.rolledBackFiles > 0 && <span>{entry.rolledBackFiles} revertido(s)</span>}
                {entry.attempts > 1 && <span>{entry.attempts} tentativas/retomadas</span>}
              </div>
              {entry.errors.length > 0 && entry.status !== 'completed' && <p className="history-errors">{entry.errors.slice(-2).join(' ')}</p>}
              {(entry.resumable || entry.rollbackAvailable) && (
                <div className="history-actions">
                  {entry.resumable && <button className="button button-primary" onClick={() => props.onResume(entry)} disabled={props.executionBusy || props.rollbackBusy}>Retomar com validação</button>}
                  {entry.rollbackAvailable && <button className="button button-secondary" onClick={() => props.onRollback(entry)} disabled={props.executionBusy || props.rollbackBusy}>{props.rollbackBusy ? 'Aguarde…' : 'Reverter arquivos registrados'}</button>}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
