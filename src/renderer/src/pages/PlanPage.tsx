import { AlertTriangle, CircleDot, ClipboardList, EyeOff, FileText, FileVideo, Info, RefreshCw } from 'lucide-react'
import type { ExecutionProgress, ExecutionResult, OrganizationPlan, PlanItemStatus, RollbackResult } from '../../../shared/types'
import { Alert, ProgressBar } from '../components/ui'
import { PageHeading } from '../components/Shell'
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
  onGoHome: () => void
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

export function PlanPage(props: PlanPageProps) {
  const { plan, planBusy, executionBusy, executionProgress, executionResult } = props
  const visibleItems = plan?.items.filter((item) => props.filter === 'all' || item.status === props.filter) ?? []
  const approvedAndFresh = Boolean(plan?.approvedAt && props.previewIsCurrent && plan.validation?.fresh)
  const canExecute = approvedAndFresh && !executionResult && !planBusy
  const excluded = plan?.excludedRelativePaths ?? []

  return (
    <section className="page-content plan-page">
      <PageHeading
        page="Plano"
        eyebrow="Cópia verificada"
        title="Plano de organização"
        description="Revalide, aprove e confirme antes de copiar. Cada arquivo é verificado por SHA-256."
        aside={<div className="read-only-tag"><CircleDot size={14} strokeWidth={1.8} aria-hidden="true" /> {executionBusy ? 'Cópia em andamento' : executionResult?.status === 'completed' ? 'Cópia concluída' : 'Execução controlada'}</div>}
      />

      {props.planError && <Alert tone="error" title="Plano não aprovado" onClose={props.onDismissPlanError}>{props.planError}</Alert>}
      {props.planNotice && !props.planError && <Alert tone="info" onClose={props.onDismissPlanNotice}>{props.planNotice}</Alert>}

      {!props.hasPreview ? (
        <div className="empty-panel plan-empty">
          <div className="panel-symbol"><ClipboardList size={23} strokeWidth={1.7} aria-hidden="true" /></div>
          <h3>Faça uma análise primeiro</h3>
          <p>O plano precisa de uma prévia atual. Volte ao início, selecione a origem e analise a biblioteca.</p>
          <button className="button button-primary" onClick={props.onGoHome}>Ir para análise</button>
        </div>
      ) : !plan ? (
        <div className="empty-panel plan-empty">
          <div className="panel-symbol"><ClipboardList size={23} strokeWidth={1.7} aria-hidden="true" /></div>
          <h3>Nenhum plano foi gerado</h3>
          <p>Usaremos a prévia atual, incluindo a associação do AniList, as correções e os arquivos ignorados, para preparar a lista de operações.</p>
          <button className="button button-primary" onClick={props.onGenerate} disabled={planBusy || executionBusy}>{planBusy ? 'Gerando plano…' : 'Gerar plano de organização'}</button>
        </div>
      ) : (
        <>
          {!props.previewIsCurrent && <div className="plan-banner plan-banner-danger"><strong>Plano desatualizado</strong><span>A prévia mudou depois que este plano foi criado. Gere um plano novo antes de validar ou aprovar.</span><button className="button button-secondary" onClick={props.onGenerate} disabled={planBusy || executionBusy}>Gerar novo plano</button></div>}
          {plan.analysisOutdated && <div className="plan-banner plan-banner-danger"><strong>A origem mudou antes da geração</strong><span>Alguns arquivos não correspondem à análise usada. Reanalise a biblioteca e gere outro plano.</span><button className="button button-secondary" onClick={props.onGoPreview}>Ir para prévia</button></div>}

          <div className="plan-summary-grid">
            {([['ready', 'Prontos', 'Serão copiados'], ['review', 'Revisão', 'Precisam de decisão'], ['conflict', 'Conflitos', 'Destinos ocupados ou duplicados'], ['pending', 'Pendentes', 'Reanálise necessária']] as const).map(([status, label, hint]) => (
              <button key={status} className={`plan-stat plan-stat-${status} ${props.filter === status ? 'plan-stat-active' : ''}`} onClick={() => props.onFilterChange(props.filter === status ? 'all' : status)} aria-pressed={props.filter === status} title="Filtrar a tabela por este status">
                <span>{label}</span><strong>{plan.summary[status]}</strong><small>{hint}</small>
              </button>
            ))}
          </div>

          {plan.destinationLibrarySummary && plan.destinationLibrarySummary.total > 0 && (
            <div className="plan-banner">
              <strong>Biblioteca existente indexada</strong>
              <span>{plan.destinationLibrarySummary.videos} vídeo(s) · {plan.destinationLibrarySummary.subtitles} legenda(s) no destino. {plan.destinationLibrarySummary.duplicateEpisodeIdentities > 0 ? `${plan.destinationLibrarySummary.duplicateEpisodeIdentities} identidade(s) de episódio duplicadas já existem e exigem revisão.` : 'O plano verifica colisões de caminho e identidade antes de aprovar.'}</span>
            </div>
          )}

          <section className="plan-toolbar-card">
            <div className="plan-toolbar-info">
              <div><span>ORIGEM</span><code>{plan.sourcePath}</code></div>
              <div><span>DESTINO</span><code>{plan.destinationPath}</code></div>
              <div><span>ANIME / ANILIST</span><code>{plan.seriesName}{plan.aniListId ? ` · AniList #${plan.aniListId}` : ' · sem associação confirmada'}</code></div>
              <div><span>PLANO</span><code>{plan.id.slice(0, 8)} · {formatDateTime(plan.generatedAt)}</code></div>
            </div>
            <div className="plan-actions">
              <button className="button button-secondary" onClick={props.onGenerate} disabled={planBusy || executionBusy}><RefreshCw size={14} aria-hidden="true" /> Regenerar</button>
              <button className="button button-secondary" onClick={props.onRevalidate} disabled={planBusy || executionBusy || !props.previewIsCurrent}>{planBusy ? 'Verificando…' : 'Revalidar'}</button>
              <button className="button button-primary" onClick={props.onApprove} disabled={!props.canApprove || planBusy || executionBusy || approvedAndFresh} title={props.blockers.join(' ')}>{approvedAndFresh ? 'Plano aprovado' : 'Aprovar plano'}</button>
              {executionBusy
                ? <button className="button button-danger" onClick={props.onCancel}>{props.resumingRunId ? 'Cancelar retomada' : 'Cancelar cópia'}</button>
                : canExecute && <button className="button button-primary" onClick={props.onExecute}>Executar cópia verificada</button>}
            </div>
          </section>

          {plan.validation && (
            <div className={`plan-validation ${plan.validation.fresh && props.previewIsCurrent ? 'plan-validation-good' : 'plan-validation-bad'}`}>
              <div><strong>{plan.validation.fresh ? 'O sistema de arquivos não mudou desde a geração' : 'O plano precisa ser regenerado'}</strong><span>Última verificação: {formatDateTime(plan.validation.checkedAt)}</span></div>
              {plan.validation.issues.length > 0 && <ul>{plan.validation.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
            </div>
          )}
          {approvedAndFresh && <div className="plan-banner plan-banner-success"><strong>Plano aprovado em {formatDateTime(plan.approvedAt!)}</strong><span>Pode ser executado após uma última confirmação. A origem sempre será preservada.</span></div>}
          {!plan.validation && <div className="plan-banner"><strong>Validação pendente</strong><span>Revalide o plano para comparar os arquivos atuais com o snapshot da geração.</span></div>}
          {props.blockers.length > 0 && props.previewIsCurrent && !executionBusy && !executionResult && (
            <section className="plan-blockers"><h3>O que impede a aprovação</h3><ul>{props.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>{(plan.summary.review > 0 || plan.summary.conflict > 0) && <button className="button button-secondary" onClick={props.onGoPreview}>Resolver na prévia</button>}</section>
          )}

          {props.executionError && <Alert tone="error" title="Execução / reversão" onClose={props.onDismissExecutionError}>{props.executionError}</Alert>}
          {(executionBusy || executionResult) && (
            <section className="plan-validation plan-validation-good execution-card">
              <div><strong>{executionTitle(executionBusy, executionResult)}</strong><span>{executionProgress?.message ?? 'Registro da execução disponível.'}</span></div>
              {executionProgress && (
                <>
                  <ProgressBar done={executionProgress.bytesCopied} total={executionProgress.totalBytes} label="Progresso da cópia" />
                  <small>{executionProgress.completedFiles}/{executionProgress.totalFiles} arquivo(s) · {formatBytes(executionProgress.bytesCopied)} / {formatBytes(executionProgress.totalBytes)}{executionProgress.currentFile ? ` · ${executionProgress.currentFile}` : ''}</small>
                </>
              )}
              {executionResult && <><p>{executionResult.copiedFiles} arquivo(s) copiados · {formatBytes(executionResult.copiedBytes)} · execução {executionResult.runId.slice(0, 8)}</p>{executionResult.rollbackAvailable && <button className="button button-secondary" onClick={props.onRollback} disabled={props.rollbackBusy}>{props.rollbackBusy ? 'Revertendo…' : 'Reverter esta execução'}</button>}</>}
              {props.rollbackResult && <small>Reversão: {props.rollbackResult.removedFiles} removido(s), {props.rollbackResult.skippedFiles} preservado(s).</small>}
            </section>
          )}
          {plan.warnings.length > 0 && <section className="warnings-card"><div className="warnings-heading"><span><AlertTriangle size={14} strokeWidth={1.9} aria-hidden="true" /></span><div><h3>Observações do plano</h3><p>Esses itens impedem ou limitam uma aprovação completa.</p></div></div><ul>{plan.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></section>}

          <section className="plan-table-card">
            <div className="card-heading table-heading">
              <div><h2>Operações propostas</h2><p>{plan.summary.total} item(ns) · {formatBytes(plan.summary.totalBytes)} no total</p></div>
              <div className="table-tools">
                <select aria-label="Filtrar itens do plano" value={props.filter} onChange={(event) => props.onFilterChange(event.target.value as PlanFilter)}>
                  <option value="all">Todos os status</option><option value="ready">Prontos</option><option value="review">Revisão</option><option value="conflict">Conflitos</option><option value="pending">Pendentes</option>
                </select>
              </div>
            </div>
            <div className="table-scroll plan-table-scroll">
              <table className="plan-table">
                <thead><tr><th>Arquivo de origem</th><th>Destino relativo</th><th>Tamanho</th><th>Status / motivo</th></tr></thead>
                <tbody>
                  {visibleItems.map((item) => (
                    <tr key={item.id}>
                      <td><div className="file-name"><span className={`file-type file-type-${item.kind}`} title={item.kind === 'video' ? 'Vídeo' : 'Legenda'}>{item.kind === 'video' ? <FileVideo size={14} strokeWidth={1.8} aria-label="Vídeo" /> : <FileText size={14} strokeWidth={1.8} aria-label="Legenda" />}</span><div><strong>{item.originalName}</strong>{item.sourceRelativePath !== item.originalName && <small>{item.sourceRelativePath}</small>}</div></div></td>
                      <td>{item.destinationRelativePath ? <code className="plan-destination">{item.destinationRelativePath}</code> : <span className="muted">Sem destino — requer revisão</span>}</td>
                      <td className="nowrap">{formatBytes(item.sizeBytes)}</td>
                      <td><div className="plan-item-status"><span className={`plan-status plan-status-${item.status}`}>{planStatusLabels[item.status]}</span><small>{item.reason}</small></div></td>
                    </tr>
                  ))}
                  {visibleItems.length === 0 && <tr><td colSpan={4} className="plan-no-rows">Não há itens para o filtro selecionado.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          {excluded.length > 0 && (
            <details className="excluded-card">
              <summary><EyeOff size={14} aria-hidden="true" /> {excluded.length} arquivo(s) ignorado(s) manualmente — não serão copiados</summary>
              <ul>{excluded.map((relativePath) => <li key={relativePath}><code>{relativePath}</code></li>)}</ul>
            </details>
          )}
          <div className="plan-footnote"><Info size={15} strokeWidth={1.8} aria-hidden="true" /><p>A aprovação marca este plano como conferido. A execução copia apenas os itens do plano, valida o SHA-256 e mantém a origem intacta. É possível reverter arquivos que ainda correspondam ao registro.</p></div>
        </>
      )}
      <footer className="bottom-bar">
        <div className="bottom-hint"><span className="hint-dot" /> <span>A origem não será modificada; a cópia exige aprovação e confirmação.</span></div>
        <div className="bottom-actions">
          <button className="button button-secondary" onClick={props.onGoPreview} disabled={!props.hasPreview}>Voltar à prévia</button>
          <button className="button button-primary" onClick={props.onGenerate} disabled={!props.hasPreview || planBusy || executionBusy}>{planBusy ? 'Gerando…' : plan ? 'Regenerar plano' : 'Gerar plano'}</button>
        </div>
      </footer>
    </section>
  )
}
