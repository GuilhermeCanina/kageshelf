import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react'
import type { ExecutionProgress, ExecutionResult, OrganizationPlan, PlanItemStatus, RollbackResult } from '../../../shared/types'
import { Alert, ProgressBar } from '../components/ui'
import { EmptyPane, InfoBar, StatusBar, Toolbar } from '../components/Shell'
import { formatBytes, formatDateTime, planStatusLabels } from '../lib/format'

export type PlanFilter = 'all' | PlanItemStatus

interface PlanPageProps {
  hasPreview: boolean
  plan: OrganizationPlan | null
  planBusy: boolean
  planError: string
  planNotice: string
  filter: PlanFilter
  previewIsCurrent: boolean
  blockers: string[]
  canApprove: boolean
  executionBusy: boolean
  executionProgress: ExecutionProgress | null
  executionResult: ExecutionResult | null
  executionError: string
  rollbackBusy: boolean
  rollbackResult: RollbackResult | null
  resumingRunId: string | null
  onFilterChange: (filter: PlanFilter) => void
  onGenerate: () => void
  onRevalidate: () => void
  onApprove: () => void
  onExecute: () => void
  onCancel: () => void
  onRollback: () => void
  onGoPreview: () => void
  onDismissPlanError: () => void
  onDismissPlanNotice: () => void
  onDismissExecutionError: () => void
}

function executionTitle(busy: boolean, result: ExecutionResult | null): string {
  if (busy) return 'Cópia em andamento'
  switch (result?.status) {
    case 'completed': return 'Cópia concluída e verificada'
    case 'cancelled': return 'Cópia cancelada'
    case 'rolled-back': return 'Execução revertida'
    case 'partially-rolled-back': return 'Reversão parcial — arquivos preservados'
    default: return 'Execução encerrada com atenção'
  }
}

const stateIcons: Record<PlanItemStatus, typeof CheckCircle2> = { ready: CheckCircle2, review: AlertTriangle, conflict: XCircle, pending: Clock }
const stateTones: Record<PlanItemStatus, string> = { ready: 'ok', review: 'warn', conflict: 'error', pending: 'info' }

function PlanState({ status }: { status: PlanItemStatus }) {
  const Icon = stateIcons[status]
  return <span className={`state state-${stateTones[status]}`}><Icon size={13} strokeWidth={2} aria-hidden="true" />{planStatusLabels[status]}</span>
}

export function PlanPage(props: PlanPageProps) {
  const { plan, planBusy, executionBusy, executionProgress, executionResult } = props
  const visibleItems = plan?.items.filter((item) => props.filter === 'all' || item.status === props.filter) ?? []
  const approvedAndFresh = Boolean(plan?.approvedAt && props.previewIsCurrent && plan.validation?.fresh)
  const canExecute = approvedAndFresh && !executionResult && !planBusy
  const excluded = plan?.excludedRelativePaths ?? []
  const filters: Array<[PlanFilter, string]> = [['all', 'Todos'], ['ready', 'Prontos'], ['review', 'Revisão'], ['conflict', 'Conflitos'], ['pending', 'Pendentes']]

  return (
    <div className="page">
      <Toolbar>
        <button className="button" onClick={props.onGenerate} disabled={!props.hasPreview || planBusy || executionBusy}>{planBusy ? 'Gerando…' : plan ? 'Gerar de novo' : 'Gerar plano'}</button>
        <button className="button" onClick={props.onRevalidate} disabled={!plan || planBusy || executionBusy || !props.previewIsCurrent} title="Confere se os arquivos de origem e destino mudaram desde a geração">Revalidar</button>
        <span className="toolbar-sep" />
        <button className="button" onClick={props.onApprove} disabled={!plan || !props.canApprove || planBusy || executionBusy || approvedAndFresh} title={props.blockers.join(' ')}>{approvedAndFresh ? 'Aprovado' : 'Aprovar'}</button>
        {executionBusy
          ? <button className="button button-danger" onClick={props.onCancel}>{props.resumingRunId ? 'Cancelar retomada' : 'Cancelar cópia'}</button>
          : <button className="button button-primary" onClick={props.onExecute} disabled={!canExecute}>Copiar arquivos</button>}
        <span className="statusbar-spacer" />
        {plan && <span className="toolbar-meta">Plano {plan.id.slice(0, 8)} · {formatDateTime(plan.generatedAt)}</span>}
      </Toolbar>

      {props.planError && <Alert tone="error" title="Plano não aprovado" onClose={props.onDismissPlanError}>{props.planError}</Alert>}
      {props.planNotice && !props.planError && !executionResult && !approvedAndFresh && <Alert tone="info" onClose={props.onDismissPlanNotice}>{props.planNotice}</Alert>}
      {props.executionError && <Alert tone="error" title="Execução" onClose={props.onDismissExecutionError}>{props.executionError}</Alert>}

      {plan && !props.previewIsCurrent && <InfoBar tone="error" action={<button className="button button-small" onClick={props.onGenerate} disabled={planBusy || executionBusy}>Gerar de novo</button>}>A lista de arquivos mudou depois que este plano foi gerado.</InfoBar>}
      {plan?.analysisOutdated && <InfoBar tone="error" action={<button className="button button-small" onClick={props.onGoPreview}>Ver arquivos</button>}>A origem mudou desde a análise. Analise de novo e gere outro plano.</InfoBar>}
      {plan && plan.validation && plan.validation.issues.length > 0 && !executionBusy && !executionResult && <InfoBar tone="error"><b>Revalidação: </b>{plan.validation.issues.join(' ')}</InfoBar>}
      {plan && props.blockers.length > 0 && props.previewIsCurrent && !executionBusy && !executionResult && (
        <InfoBar tone="warn" action={(plan.summary.review > 0 || plan.summary.conflict > 0) ? <button className="button button-small" onClick={props.onGoPreview}>Resolver</button> : undefined}>{props.blockers.join(' ')}</InfoBar>
      )}
      {approvedAndFresh && !executionBusy && !executionResult && <InfoBar tone="ok">Aprovado em {formatDateTime(plan!.approvedAt!)}. Clique em “Copiar arquivos” para executar; a origem é preservada.</InfoBar>}
      {(executionBusy || executionResult) && (
        <InfoBar tone={executionResult && executionResult.status !== 'completed' ? 'warn' : executionBusy ? 'info' : 'ok'} action={executionResult?.rollbackAvailable ? <button className="button button-small" onClick={props.onRollback} disabled={props.rollbackBusy}>{props.rollbackBusy ? 'Revertendo…' : 'Reverter'}</button> : undefined}>
          <b>{executionTitle(executionBusy, executionResult)}</b>
          {executionResult && <> — {executionResult.copiedFiles} arquivo(s), {formatBytes(executionResult.copiedBytes)}</>}
          {props.rollbackResult && <> · Reversão: {props.rollbackResult.removedFiles} removido(s), {props.rollbackResult.skippedFiles} preservado(s)</>}
          {executionBusy && executionProgress && <> — {executionProgress.message}</>}
        </InfoBar>
      )}

      {!props.hasPreview ? (
        <div className="split split-empty"><EmptyPane title="Nada para planejar" action={<button className="button" onClick={props.onGoPreview}>Ir para Arquivos</button>}>Analise uma pasta na aba Arquivos primeiro.</EmptyPane></div>
      ) : !plan ? (
        <div className="split split-empty"><EmptyPane title="Nenhum plano gerado" action={<button className="button button-primary" onClick={props.onGenerate} disabled={planBusy || executionBusy}>{planBusy ? 'Gerando…' : 'Gerar plano'}</button>}>O plano lista cada cópia que será feita, já com as correções e a associação do AniList, e confere conflitos no destino.</EmptyPane></div>
      ) : (
        <section className="list-pane">
          <div className="list-toolbar">
            <div className="segmented" role="group" aria-label="Filtrar itens do plano">
              {filters.map(([key, label]) => (
                <button key={key} className={props.filter === key ? 'segmented-active' : ''} aria-pressed={props.filter === key} onClick={() => props.onFilterChange(key)} disabled={key !== 'all' && plan.summary[key] === 0 && props.filter !== key}>
                  {label} <span className="count">{key === 'all' ? plan.summary.total : plan.summary[key]}</span>
                </button>
              ))}
            </div>
            {plan.destinationLibrarySummary && plan.destinationLibrarySummary.total > 0 && (
              <span className="toolbar-meta" title="Arquivos que já existem na pasta de destino">Destino já tem {plan.destinationLibrarySummary.videos} vídeo(s) e {plan.destinationLibrarySummary.subtitles} legenda(s){plan.destinationLibrarySummary.duplicateEpisodeIdentities > 0 ? ` · ${plan.destinationLibrarySummary.duplicateEpisodeIdentities} episódio(s) repetido(s)` : ''}</span>
            )}
          </div>
          <div className="table-scroll">
            <table className="list plan-list">
              <colgroup><col className="col-name" /><col className="col-name" /><col className="col-size" /><col className="col-state" /><col className="col-reason" /></colgroup>
              <thead><tr><th>Origem</th><th>Destino</th><th className="num">Tamanho</th><th>Estado</th><th>Motivo</th></tr></thead>
              <tbody>
                {visibleItems.map((item) => (
                  <tr key={item.id}>
                    <td title={item.sourceRelativePath}>{item.kind === 'subtitle' && <span className="kind-tag">legenda</span>}{item.originalName}</td>
                    <td title={item.destinationRelativePath ?? undefined}>{item.destinationRelativePath ?? <span className="dim">—</span>}</td>
                    <td className="num">{formatBytes(item.sizeBytes)}</td>
                    <td><PlanState status={item.status} /></td>
                    <td className="dim" title={item.reason}>{item.reason}</td>
                  </tr>
                ))}
                {visibleItems.length === 0 && <tr className="no-rows"><td colSpan={5}>Nenhum item com esse estado.</td></tr>}
              </tbody>
            </table>
          </div>
          {(excluded.length > 0 || plan.warnings.length > 0) && (
            <div className="list-footer">
              {excluded.length > 0 && <details><summary>{excluded.length} arquivo(s) ignorado(s) não serão copiados</summary><ul className="plain-list">{excluded.map((relativePath) => <li key={relativePath}>{relativePath}</li>)}</ul></details>}
              {plan.warnings.length > 0 && <details><summary>{plan.warnings.length} observação(ões)</summary><ul className="plain-list">{plan.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></details>}
            </div>
          )}
        </section>
      )}

      <StatusBar>
        {plan ? (
          <>
            <span title={plan.sourcePath}>{plan.seriesName}{plan.aniListId ? ` · AniList #${plan.aniListId}` : ''}</span>
            <span>{plan.summary.total} item(ns) · {formatBytes(plan.summary.totalBytes)}</span>
            <span className="statusbar-path" title={plan.destinationPath}>→ {plan.destinationPath}</span>
          </>
        ) : <span>Sem plano</span>}
        <span className="statusbar-spacer" />
        {executionProgress && executionBusy && (
          <>
            <span>{executionProgress.completedFiles}/{executionProgress.totalFiles} · {formatBytes(executionProgress.bytesCopied)} de {formatBytes(executionProgress.totalBytes)}</span>
            <ProgressBar done={executionProgress.bytesCopied} total={executionProgress.totalBytes} label="Progresso da cópia" />
          </>
        )}
      </StatusBar>
    </div>
  )
}
