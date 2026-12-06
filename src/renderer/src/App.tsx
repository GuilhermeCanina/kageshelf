import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2, CircleDot, ClipboardList, FileText, Folder, FolderOpen, HardDrive, Plus, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import type { EpisodeCorrection, ExecutionHistoryEntry, ExecutionProgress, ExecutionResult, RollbackResult, ScanResult, PreviewRow, OrganizationPlan } from '../../shared/types'
import type { AniListAnime } from '../../shared/anilistTypes'
import { aniListYear, applyAniListMetadataToPreview, applyEpisodeCorrectionsToPreview, countPreviewRows, preferredAniListTitle, revalidatePreview } from '../../shared/previewMetadata'
import { planBlockerMessages, planCanBeApproved, previewSignature } from '../../shared/organizationPlan'
import { Alert, useConfirm } from './components/ui'
import { Sidebar, WorkflowStepper, type NavItem, type WorkflowStep } from './components/Shell'
import { filterPreviewRows, PreviewTable, rowNeedsReview, type PreviewFilter } from './components/PreviewTable'
import { CorrectionPanel, type CorrectionDraft } from './components/CorrectionPanel'
import { AniListPanel, DestinationTree, ReviewQueueCard, SeriesCard } from './components/LibraryPanels'
import { PlanPage, type PlanFilter } from './pages/PlanPage'
import { HistoryPage } from './pages/HistoryPage'
import { SettingsPage } from './pages/SettingsPage'
import { errorMessage, formatBytes } from './lib/format'

function EmptyState({ onPick }: { onPick: () => void }) {
  return (
    <div className="empty-state">
      <div className="empty-illustration"><FolderOpen size={31} strokeWidth={1.7} aria-hidden="true" /><i><Plus size={14} strokeWidth={2} aria-hidden="true" /></i></div>
      <h2>Vamos organizar seus animes?</h2>
      <p>Escolha a pasta de uma série. O KageShelf identifica os episódios, sugere nomes no padrão do Jellyfin e só copia depois da sua aprovação. A origem permanece intacta.</p>
      <button className="button button-primary" onClick={onPick}>Escolher pasta de origem</button>
    </div>
  )
}

const howItWorks = [
  ['Analise', 'Vídeos e legendas são lidos sem alterar nada.'],
  ['Revise', 'Corrija episódios, associe o AniList ou ignore extras.'],
  ['Aprove', 'O plano checa conflitos e destinos existentes.'],
  ['Copie', 'Cada arquivo é verificado por SHA-256 e pode ser revertido.']
]

export default function App() {
  const [activeNav, setActiveNav] = useState<NavItem>('Início')
  const [sourcePath, setSourcePath] = useState('')
  const [destinationPath, setDestinationPath] = useState('')
  const [result, setResult] = useState<ScanResult | null>(null)
  const [baseResult, setBaseResult] = useState<ScanResult | null>(null)
  const [destinationIsAutomatic, setDestinationIsAutomatic] = useState(true)
  const [selectedRow, setSelectedRow] = useState<PreviewRow | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<PreviewFilter>('all')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [aniListQuery, setAniListQuery] = useState('')
  const [aniListResults, setAniListResults] = useState<AniListAnime[]>([])
  const [selectedAnime, setSelectedAnime] = useState<AniListAnime | null>(null)
  const [aniListBusy, setAniListBusy] = useState(false)
  const [aniListError, setAniListError] = useState('')
  const [aniListNotice, setAniListNotice] = useState('')
  const [episodeCorrections, setEpisodeCorrections] = useState<EpisodeCorrection[]>([])
  const [correctionBusy, setCorrectionBusy] = useState(false)
  const [correctionError, setCorrectionError] = useState('')
  const [organizationPlan, setOrganizationPlan] = useState<OrganizationPlan | null>(null)
  const [planBusy, setPlanBusy] = useState(false)
  const [planError, setPlanError] = useState('')
  const [planNotice, setPlanNotice] = useState('')
  const [planFilter, setPlanFilter] = useState<PlanFilter>('all')
  const [executionBusy, setExecutionBusy] = useState(false)
  const [executionProgress, setExecutionProgress] = useState<ExecutionProgress | null>(null)
  const [executionResult, setExecutionResult] = useState<ExecutionResult | null>(null)
  const [executionError, setExecutionError] = useState('')
  const [rollbackBusy, setRollbackBusy] = useState(false)
  const [rollbackResult, setRollbackResult] = useState<RollbackResult | null>(null)
  const [executionHistory, setExecutionHistory] = useState<ExecutionHistoryEntry[]>([])
  const [historyBusy, setHistoryBusy] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [historyActionRunId, setHistoryActionRunId] = useState<string | null>(null)
  const analysisRequestId = useRef(0)
  const planRequestId = useRef(0)
  const aniListSearchRequestId = useRef(0)
  const [confirmDialog, confirm] = useConfirm()

  function invalidateAnalysisRequest(): void {
    analysisRequestId.current += 1
    aniListSearchRequestId.current += 1
    setBusy(false)
    setAniListBusy(false)
    setCorrectionBusy(false)

    // A changed preview context invalidates any in-flight plan request and
    // revokes approval of a plan built from the previous context. Keep the
    // active plan intact while copying so its cancel action remains available.
    if (!executionBusy) {
      planRequestId.current += 1
      setPlanBusy(false)
      setOrganizationPlan((current) => {
        if (!current) return current
        const reason = 'O contexto da prévia foi alterado. Revalide o plano antes de aprová-lo novamente.'
        const issues = current.validation?.issues ?? []
        return {
          ...current,
          approvedAt: null,
          validation: {
            checkedAt: new Date().toISOString(),
            fresh: false,
            issues: issues.includes(reason) ? issues : [...issues, reason]
          }
        }
      })
    }
  }

  function resetSourceContext(): void {
    setResult(null)
    setBaseResult(null)
    setSelectedRow(null)
    setEpisodeCorrections([])
    setCorrectionError('')
    setAniListResults([])
    setSelectedAnime(null)
    setAniListError('')
    setAniListNotice('')
  }

  useEffect(() => window.kageShelf.onExecutionProgress(setExecutionProgress), [])
  useEffect(() => { if (activeNav === 'Relatórios') void refreshExecutionHistory() }, [activeNav])

  const rowCounts = useMemo(() => countPreviewRows(result?.rows ?? []), [result])
  const visibleRows = useMemo(() => result ? filterPreviewRows(result.rows, search, filter) : [], [result, search, filter])
  const pendingRows = useMemo(() => result?.rows.filter(rowNeedsReview) ?? [], [result])

  function navigate(item: NavItem): void {
    setActiveNav(item)
    setError('')
    setNotice('')
  }

  async function pickSource(): Promise<void> {
    if (executionBusy) return
    setError('')
    setNotice('')
    let selectionRequestId: number | null = null
    try {
      const picked = await window.kageShelf.selectDirectory(sourcePath || undefined)
      if (!picked) return
      invalidateAnalysisRequest()
      selectionRequestId = analysisRequestId.current
      setSourcePath(picked)
      setDestinationPath('')
      setDestinationIsAutomatic(true)
      // Clear the previous preview/plan context before waiting for IPC.
      resetSourceContext()

      const suggested = await window.kageShelf.defaultDestination(picked)
      // Do not let a stale picker response overwrite a newer path selection.
      if (selectionRequestId === null || analysisRequestId.current !== selectionRequestId) return
      setDestinationPath(suggested)
    } catch (cause) {
      if (selectionRequestId !== null && analysisRequestId.current !== selectionRequestId) return
      setError(errorMessage(cause))
    }
  }

  async function pickDestination(): Promise<void> {
    if (executionBusy) return
    setError('')
    setNotice('')
    try {
      const picked = await window.kageShelf.selectDirectory(destinationPath || undefined)
      if (!picked) return
      invalidateAnalysisRequest()
      setDestinationPath(picked)
      setDestinationIsAutomatic(false)
      setResult(null)
      setBaseResult(null)
      setSelectedRow(null)
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }

  async function analyze(): Promise<void> {
    if (executionBusy) return
    invalidateAnalysisRequest()
    const requestId = analysisRequestId.current
    const requestedSourcePath = sourcePath
    const requestedDestinationPath = destinationPath
    const useAutomaticDestination = destinationIsAutomatic
    const isCurrentRequest = () => analysisRequestId.current === requestId

    setError('')
    setNotice('')
    setSelectedRow(null)
    setCorrectionError('')
    setBusy(true)
    try {
      const scanned = await window.kageShelf.scan(requestedSourcePath, requestedDestinationPath)
      if (!isCurrentRequest()) return

      setBaseResult(scanned)
      setDestinationPath(scanned.destinationPath)
      setAniListQuery(scanned.seriesName)
      setAniListResults([])
      setAniListError('')
      setAniListNotice('')
      setSelectedAnime(null)

      let corrections: EpisodeCorrection[] = []
      try {
        corrections = await window.kageShelf.getEpisodeCorrections(requestedSourcePath)
      } catch (correctionCause) {
        if (!isCurrentRequest()) return
        setCorrectionError(errorMessage(correctionCause))
      }
      if (!isCurrentRequest()) return

      setEpisodeCorrections(corrections)
      const correctedPreview = applyEpisodeCorrectionsToPreview(scanned, corrections)
      let shownPreview = correctedPreview
      let targetPath = scanned.destinationPath

      try {
        const association = await window.kageShelf.getAniListAssociation(requestedSourcePath)
        if (!isCurrentRequest()) return
        if (association) {
          if (useAutomaticDestination) {
            targetPath = await window.kageShelf.defaultDestinationForAnime(
              requestedSourcePath,
              preferredAniListTitle(association.anime, scanned.seriesName),
              aniListYear(association.anime)
            )
            if (!isCurrentRequest()) return
          }
          setSelectedAnime(association.anime)
          setAniListQuery(preferredAniListTitle(association.anime, scanned.seriesName))
          setAniListNotice(`Associação salva recuperada para AniList #${association.anime.id}.`)
          shownPreview = applyAniListMetadataToPreview(correctedPreview, association.anime, targetPath)
        }
      } catch (associationCause) {
        if (!isCurrentRequest()) return
        setAniListError(errorMessage(associationCause))
      }
      if (!isCurrentRequest()) return

      setDestinationPath(targetPath)
      setResult(shownPreview)
      setSearch('')
      setFilter('all')
      if (shownPreview.rows.length > 0) setActiveNav('Prévia')
      const counts = countPreviewRows(shownPreview.rows)
      if (counts.needsReview > 0) setNotice(`Análise concluída em ${scanned.scanDurationMs} ms: ${counts.identified} identificado(s), ${counts.needsReview} precisam de revisão. Nenhum arquivo foi alterado.`)
      else setNotice(`Análise concluída em ${scanned.scanDurationMs} ms: todos os ${counts.identified} vídeo(s) foram identificados. Nenhum arquivo foi alterado.`)
    } catch (cause) {
      if (!isCurrentRequest()) return
      setError(errorMessage(cause))
      setResult(null)
      setBaseResult(null)
      setEpisodeCorrections([])
    } finally {
      if (isCurrentRequest()) setBusy(false)
    }
  }

  async function generateOrganizationPlan(): Promise<void> {
    if (executionBusy) return
    if (!result) {
      setPlanError('Analise uma pasta antes de gerar um plano de organização.')
      setActiveNav('Plano')
      return
    }
    const requestId = ++planRequestId.current
    setPlanBusy(true)
    setPlanError('')
    setPlanNotice('')
    try {
      const plan = await window.kageShelf.buildOrganizationPlan(result, selectedAnime?.id ?? null)
      if (requestId !== planRequestId.current) return
      setOrganizationPlan(plan)
      setPlanFilter('all')
      setExecutionProgress(null)
      setExecutionResult(null)
      setExecutionError('')
      setRollbackResult(null)
      setPlanNotice(`Plano ${plan.id.slice(0, 8)} gerado. Nenhum arquivo foi alterado.`)
      setActiveNav('Plano')
    } catch (cause) {
      if (requestId !== planRequestId.current) return
      setPlanError(errorMessage(cause))
      setActiveNav('Plano')
    } finally {
      if (requestId === planRequestId.current) setPlanBusy(false)
    }
  }

  async function revalidateOrganizationPlan(): Promise<void> {
    if (!organizationPlan || executionBusy) return
    const currentSignature = result ? previewSignature(result) : null
    if (currentSignature !== organizationPlan.previewSignature) {
      setPlanError('A prévia mudou desde a geração deste plano. Gere um novo plano antes de validá-lo.')
      return
    }
    const requestId = ++planRequestId.current
    setPlanBusy(true)
    setPlanError('')
    setPlanNotice('')
    try {
      const validation = await window.kageShelf.validateOrganizationPlan(organizationPlan)
      if (requestId !== planRequestId.current) return
      setOrganizationPlan({ ...organizationPlan, validation, approvedAt: null })
      setPlanNotice(validation.fresh
        ? 'A origem e os destinos foram rechecados. O plano continua somente leitura.'
        : 'Foram detectadas mudanças desde a geração do plano. Reanalise e gere um plano novo.')
    } catch (cause) {
      if (requestId !== planRequestId.current) return
      setPlanError(errorMessage(cause))
    } finally {
      if (requestId === planRequestId.current) setPlanBusy(false)
    }
  }

  async function approveOrganizationPlan(): Promise<void> {
    if (!organizationPlan || executionBusy) return
    const currentSignature = result ? previewSignature(result) : null
    const blockers = planBlockerMessages(organizationPlan, currentSignature)
    if (blockers.length > 0 || !planCanBeApproved(organizationPlan, currentSignature)) {
      setPlanError(`O plano ainda não pode ser aprovado: ${blockers.join(' ')}`)
      return
    }

    // Recheck the filesystem immediately before a local approval. This is still
    // a read-only operation; it does not execute the plan.
    const requestId = ++planRequestId.current
    setPlanBusy(true)
    setPlanError('')
    try {
      const approval = await window.kageShelf.approveOrganizationPlan(organizationPlan.id, organizationPlan.previewSignature)
      if (requestId !== planRequestId.current) return
      setOrganizationPlan({ ...organizationPlan, validation: approval.validation, approvedAt: approval.approvedAt })
      setPlanNotice('Plano aprovado. A cópia só começa após uma confirmação final.')
    } catch (cause) {
      if (requestId !== planRequestId.current) return
      setPlanError(errorMessage(cause))
    } finally {
      if (requestId === planRequestId.current) setPlanBusy(false)
    }
  }

  async function executeApprovedOrganizationPlan(): Promise<void> {
    if (!organizationPlan || !organizationPlan.approvedAt || executionBusy || planBusy) return
    const currentSignature = result ? previewSignature(result) : null
    if (currentSignature !== organizationPlan.previewSignature) {
      setPlanError('A prévia mudou desde a geração deste plano. Gere um novo plano antes de executar a cópia.')
      return
    }
    if (!organizationPlan.validation?.fresh) {
      setPlanError('Revalide o plano antes de executar a cópia.')
      return
    }
    const plan = organizationPlan
    const confirmed = await confirm({
      title: 'Executar cópia verificada?',
      body: <><p>Serão copiados <b>{plan.items.length} arquivo(s)</b> ({formatBytes(plan.summary.totalBytes)}) para:</p><code className="modal-path">{plan.destinationPath}</code><p>A origem será preservada e cada cópia é conferida por SHA-256.</p></>,
      confirmLabel: 'Copiar arquivos'
    })
    if (!confirmed) return
    setExecutionBusy(true)
    setExecutionError('')
    setExecutionResult(null)
    setRollbackResult(null)
    setExecutionProgress({ runId: '', planId: plan.id, stage: 'preparing', completedFiles: 0, totalFiles: plan.items.length, bytesCopied: 0, totalBytes: plan.summary.totalBytes, currentFile: null, message: 'Validando plano antes de iniciar.' })
    try {
      const outcome = await window.kageShelf.executeOrganizationPlan(plan.id)
      setExecutionResult(outcome)
      setOrganizationPlan((current) => current && current.id === outcome.planId ? { ...current, approvedAt: null, validation: { checkedAt: new Date().toISOString(), fresh: false, issues: ['A execução alterou o destino; gere e valide um novo plano antes de outra operação.'] } } : current)
      if (outcome.status === 'completed') setPlanNotice(`Cópia concluída: ${outcome.copiedFiles} arquivo(s), com verificação SHA-256.`)
      else if (outcome.status === 'cancelled') setPlanNotice(`Execução cancelada após copiar ${outcome.copiedFiles} arquivo(s). Os arquivos concluídos foram preservados.`)
      else setExecutionError(outcome.errors.join(' ') || 'A execução terminou com falha. Confira o registro antes de tentar novamente.')
    } catch (cause) {
      setExecutionError(errorMessage(cause))
    } finally {
      setExecutionBusy(false)
    }
  }

  async function cancelActiveExecution(): Promise<void> {
    if (!executionBusy) return
    if (historyActionRunId) {
      await window.kageShelf.cancelOrganizationExecution(historyActionRunId)
      return
    }
    if (!organizationPlan) return
    await window.kageShelf.cancelOrganizationExecution(organizationPlan.id)
    setPlanNotice('Cancelamento solicitado. A cópia atual será interrompida de forma controlada.')
  }

  async function rollbackLastExecution(): Promise<void> {
    if (!executionResult?.rollbackAvailable || rollbackBusy) return
    const confirmed = await confirm({
      title: 'Reverter esta execução?',
      body: <p>Só serão removidos arquivos criados por ela que ainda correspondam ao conteúdo verificado. Arquivos alterados depois da cópia são preservados.</p>,
      confirmLabel: 'Reverter',
      danger: true
    })
    if (!confirmed) return
    setRollbackBusy(true)
    setExecutionError('')
    try {
      const rollback = await window.kageShelf.rollbackOrganizationExecution(executionResult.runId)
      setRollbackResult(rollback)
      if (rollback.errors.length) setExecutionError(rollback.errors.join(' '))
      else setPlanNotice(`Reversão concluída: ${rollback.removedFiles} arquivo(s) removido(s). A origem permaneceu intacta.`)
      setExecutionResult((current) => current ? { ...current, status: rollback.skippedFiles === 0 ? 'rolled-back' : 'partially-rolled-back', rollbackAvailable: rollback.skippedFiles > 0, errors: [...current.errors, ...rollback.errors] } : current)
    } catch (cause) {
      setExecutionError(errorMessage(cause))
    } finally {
      setRollbackBusy(false)
    }
  }

  async function refreshExecutionHistory(): Promise<void> {
    setHistoryBusy(true)
    setHistoryError('')
    try {
      setExecutionHistory(await window.kageShelf.listOrganizationExecutionHistory())
    } catch (cause) {
      setHistoryError(errorMessage(cause))
    } finally {
      setHistoryBusy(false)
    }
  }

  async function resumeHistoryExecution(entry: ExecutionHistoryEntry): Promise<void> {
    if (!entry.resumable || executionBusy) return
    setHistoryActionRunId(entry.runId)
    setExecutionBusy(true)
    setExecutionError('')
    setExecutionResult(null)
    setExecutionProgress({ runId: entry.runId, planId: entry.planId, stage: 'preparing', completedFiles: entry.completedFiles, totalFiles: entry.totalFiles, bytesCopied: entry.copiedBytes, totalBytes: 0, currentFile: null, message: 'Revalidando os arquivos antes de retomar.' })
    try {
      const outcome = await window.kageShelf.resumeOrganizationExecution(entry.runId)
      setExecutionResult(outcome)
      if (outcome.status === 'completed') setNotice(`Retomada concluída: ${outcome.copiedFiles} arquivo(s) verificados.`)
      else if (outcome.status === 'cancelled') setNotice(`Retomada cancelada após ${outcome.copiedFiles} arquivo(s) concluídos.`)
      else setExecutionError(outcome.errors.join(' ') || 'A retomada terminou com atenção. Confira o histórico.')
    } catch (cause) {
      setExecutionError(errorMessage(cause))
    } finally {
      setExecutionBusy(false)
      setHistoryActionRunId(null)
      await refreshExecutionHistory()
    }
  }

  async function rollbackHistoryExecution(entry: ExecutionHistoryEntry): Promise<void> {
    if (!entry.rollbackAvailable || executionBusy || rollbackBusy) return
    const confirmed = await confirm({
      title: `Reverter a execução ${entry.runId.slice(0, 8)}?`,
      body: <p>Só serão removidos arquivos ainda idênticos aos registrados. Arquivos alterados serão preservados.</p>,
      confirmLabel: 'Reverter',
      danger: true
    })
    if (!confirmed) return
    setRollbackBusy(true)
    setHistoryError('')
    try {
      const rollback = await window.kageShelf.rollbackOrganizationExecution(entry.runId)
      if (rollback.errors.length) setHistoryError(rollback.errors.join(' '))
      else setNotice(`Reversão concluída: ${rollback.removedFiles} arquivo(s) removido(s).`)
      await refreshExecutionHistory()
    } catch (cause) {
      setHistoryError(errorMessage(cause))
    } finally {
      setRollbackBusy(false)
    }
  }

  async function searchAniList(): Promise<void> {
    if (executionBusy) return
    const requestId = ++aniListSearchRequestId.current
    const query = aniListQuery
    setAniListError('')
    setAniListNotice('')
    setAniListBusy(true)
    try {
      const response = await window.kageShelf.searchAniList(query)
      if (requestId !== aniListSearchRequestId.current) return
      setAniListResults(response.results)
      if (response.results.length === 0) {
        setAniListNotice('Nenhuma correspondência encontrada. Tente outro título ou pesquise pelo nome romanizado.')
      } else if (response.cached) {
        setAniListNotice(`${response.results.length} resultado(s) recuperado(s) do cache local.`)
      } else {
        setAniListNotice(`${response.results.length} candidato(s) encontrado(s). Confira o ano e o formato antes de associar.`)
      }
    } catch (cause) {
      if (requestId !== aniListSearchRequestId.current) return
      setAniListError(errorMessage(cause))
      setAniListResults([])
    } finally {
      if (requestId === aniListSearchRequestId.current) setAniListBusy(false)
    }
  }

  async function chooseAniListAnime(anime: AniListAnime): Promise<void> {
    if (executionBusy) return
    if (!sourcePath.trim() || !baseResult) {
      setAniListError('Analise uma pasta antes de associar os metadados do AniList.')
      return
    }

    invalidateAnalysisRequest()
    const requestId = analysisRequestId.current
    const requestedSourcePath = sourcePath
    const requestedBaseResult = baseResult
    const requestedCorrections = episodeCorrections
    const requestedDestinationPath = destinationPath
    const useAutomaticDestination = destinationIsAutomatic
    const requestedSelectedRow = selectedRow

    setAniListBusy(true)
    setAniListError('')
    setAniListNotice('')
    try {
      let targetPath = requestedDestinationPath || requestedBaseResult.destinationPath
      if (useAutomaticDestination) {
        targetPath = await window.kageShelf.defaultDestinationForAnime(
          requestedSourcePath,
          preferredAniListTitle(anime, requestedBaseResult.seriesName),
          aniListYear(anime)
        )
        if (analysisRequestId.current !== requestId) return
      }
      await window.kageShelf.saveAniListAssociation(requestedSourcePath, anime)
      if (analysisRequestId.current !== requestId) return
      setSelectedAnime(anime)
      setAniListResults([])
      setAniListQuery(preferredAniListTitle(anime, requestedBaseResult.seriesName))
      setDestinationPath(targetPath)
      const correctedBase = applyEpisodeCorrectionsToPreview(requestedBaseResult, requestedCorrections)
      const metadataPreview = applyAniListMetadataToPreview(correctedBase, anime, targetPath)
      setResult(metadataPreview)
      if (requestedSelectedRow) setSelectedRow(metadataPreview.rows.find((row) => row.id === requestedSelectedRow.id) ?? null)
      setAniListNotice(`Associado a “${metadataPreview.seriesName}”. A escolha foi salva localmente e atualizou a prévia.`)
      setNotice('Metadados aplicados à prévia. Nenhum arquivo foi alterado.')
    } catch (cause) {
      if (analysisRequestId.current !== requestId) return
      setAniListError(errorMessage(cause))
    } finally {
      if (analysisRequestId.current === requestId) setAniListBusy(false)
    }
  }

  async function clearAniListAnime(): Promise<void> {
    if (executionBusy) return
    invalidateAnalysisRequest()
    const requestId = analysisRequestId.current
    const requestedSourcePath = sourcePath
    const requestedBaseResult = baseResult
    const requestedCorrections = episodeCorrections
    const requestedDestinationPath = destinationPath
    const useAutomaticDestination = destinationIsAutomatic
    const requestedSelectedRow = selectedRow

    setAniListBusy(true)
    setAniListError('')
    try {
      if (requestedSourcePath.trim()) await window.kageShelf.removeAniListAssociation(requestedSourcePath)
      if (analysisRequestId.current !== requestId) return

      let resetPath = requestedDestinationPath || requestedBaseResult?.destinationPath || ''
      if (requestedBaseResult && useAutomaticDestination) {
        resetPath = await window.kageShelf.defaultDestination(requestedSourcePath)
        if (analysisRequestId.current !== requestId) return
      }

      setSelectedAnime(null)
      setAniListResults([])
      if (requestedBaseResult) {
        const correctedBase = applyEpisodeCorrectionsToPreview(requestedBaseResult, requestedCorrections)
        const restored = revalidatePreview(correctedBase, correctedBase.seriesName, resetPath)
        setResult(restored)
        setDestinationPath(resetPath)
        setSelectedRow(requestedSelectedRow ? restored.rows.find((row) => row.id === requestedSelectedRow.id) ?? null : null)
      }
      setAniListNotice('Associação local removida. A prévia voltou a usar o nome da pasta de origem. Nenhum arquivo foi alterado.')
      setNotice('Associação removida. Nenhum arquivo foi alterado.')
    } catch (cause) {
      if (analysisRequestId.current !== requestId) return
      setAniListError(errorMessage(cause))
    } finally {
      if (analysisRequestId.current === requestId) setAniListBusy(false)
    }
  }

  function selectPreviewRow(row: PreviewRow | null): void {
    setSelectedRow(row)
    setCorrectionError('')
  }

  /** Select the next row that still blocks the plan, starting after `afterId`. */
  function selectNextPendingRow(rows: PreviewRow[], afterId: string | null): PreviewRow | null {
    const pending = rows.filter(rowNeedsReview)
    if (pending.length === 0) return null
    const startIndex = afterId ? rows.findIndex((row) => row.id === afterId) : -1
    const next = rows.slice(startIndex + 1).find(rowNeedsReview) ?? pending[0]
    if (!filterPreviewRows([next], search, filter).length) {
      // Make sure the newly selected row is visible in the table.
      setSearch('')
      setFilter('review')
    }
    selectPreviewRow(next)
    return next
  }

  function currentPreviewWithCorrections(corrections: EpisodeCorrection[]): ScanResult | null {
    if (!baseResult) return null
    const corrected = applyEpisodeCorrectionsToPreview(baseResult, corrections)
    return selectedAnime
      ? applyAniListMetadataToPreview(corrected, selectedAnime, destinationPath || corrected.destinationPath)
      : revalidatePreview(corrected, corrected.seriesName, destinationPath || corrected.destinationPath)
  }

  /** Re-render the preview after a correction change and keep the review flow moving. */
  function applyCorrectionChange(nextCorrections: EpisodeCorrection[], row: PreviewRow, advance: boolean): void {
    setEpisodeCorrections(nextCorrections)
    const nextPreview = currentPreviewWithCorrections(nextCorrections)
    if (!nextPreview) return
    setResult(nextPreview)
    const refreshedRow = nextPreview.rows.find((candidate) => candidate.id === row.id) ?? null
    if (advance && refreshedRow && !rowNeedsReview(refreshedRow) && selectNextPendingRow(nextPreview.rows, row.id)) return
    selectPreviewRow(refreshedRow)
  }

  async function saveManualCorrection(draft: CorrectionDraft): Promise<void> {
    if (executionBusy) return
    const row = selectedRow
    if (!row || !baseResult || !sourcePath.trim()) return
    setCorrectionError('')

    const correction: EpisodeCorrection = {
      relativePath: row.relativePath,
      originalName: row.originalName,
      sizeBytes: row.sizeBytes,
      modifiedAtMs: row.modifiedAtMs,
      contentKind: draft.kind,
      specialLabel: draft.kind === 'special'
        ? `${(row.specialLabel ?? 'Special').replace(/\s+\d{1,3}$/, '').trim()} ${String(draft.episode).padStart(2, '0')}`
        : null,
      season: draft.season,
      episode: draft.episode,
      updatedAt: new Date().toISOString()
    }
    const wasPending = rowNeedsReview(row)

    invalidateAnalysisRequest()
    const requestId = analysisRequestId.current
    setCorrectionBusy(true)
    try {
      const saved = await window.kageShelf.saveEpisodeCorrection(sourcePath, correction)
      if (analysisRequestId.current !== requestId) return
      applyCorrectionChange([...episodeCorrections.filter((item) => item.relativePath !== saved.relativePath), saved], row, wasPending)
      setNotice(draft.kind === 'excluded'
        ? `“${row.originalName}” será ignorado no plano. Nenhum arquivo foi alterado.`
        : 'Correção salva localmente e aplicada à prévia. Nenhum arquivo foi alterado.')
    } catch (cause) {
      if (analysisRequestId.current !== requestId) return
      setCorrectionError(errorMessage(cause))
    } finally {
      if (analysisRequestId.current === requestId) setCorrectionBusy(false)
    }
  }

  async function removeManualCorrection(): Promise<void> {
    if (executionBusy) return
    const row = selectedRow
    if (!row || !sourcePath.trim()) return
    invalidateAnalysisRequest()
    const requestId = analysisRequestId.current
    setCorrectionBusy(true)
    setCorrectionError('')
    try {
      await window.kageShelf.removeEpisodeCorrection(sourcePath, row.relativePath)
      if (analysisRequestId.current !== requestId) return
      applyCorrectionChange(episodeCorrections.filter((item) => item.relativePath !== row.relativePath), row, false)
      setNotice('Correção removida. A identificação automática voltou à prévia; nenhum arquivo foi alterado.')
    } catch (cause) {
      if (analysisRequestId.current !== requestId) return
      setCorrectionError(errorMessage(cause))
    } finally {
      if (analysisRequestId.current === requestId) setCorrectionBusy(false)
    }
  }

  const currentPreviewSignature = result ? previewSignature(result) : null
  const planPreviewIsCurrent = Boolean(organizationPlan && currentPreviewSignature === organizationPlan.previewSignature)
  const planBlockers = organizationPlan ? planBlockerMessages(organizationPlan, currentPreviewSignature) : []
  const canApproveCurrentPlan = Boolean(organizationPlan && planCanBeApproved(organizationPlan, currentPreviewSignature))

  // Each step implies the previous ones, so the indicator never shows gaps.
  const workflowOrder: WorkflowStep[] = ['source', 'preview', 'plan', 'copy']
  const reachedIndex = executionResult?.status === 'completed' ? 4
    : organizationPlan?.approvedAt && planPreviewIsCurrent ? 3
      : result && rowCounts.needsReview === 0 && rowCounts.identified > 0 ? 2
        : result ? 1 : 0
  const completedSteps = new Set<WorkflowStep>(workflowOrder.slice(0, reachedIndex))
  const currentStep = workflowOrder[Math.min(reachedIndex, workflowOrder.length - 1)]

  const pageTitle = activeNav === 'Início' ? 'Visão geral' : activeNav
  const navCounts: Partial<Record<NavItem, number>> = {}
  if (result) navCounts['Prévia'] = rowCounts.needsReview > 0 ? rowCounts.needsReview : result.videoCount
  if (organizationPlan) navCounts['Plano'] = organizationPlan.summary.total

  return (
    <div className="app-shell">
      <Sidebar active={activeNav} counts={navCounts} onNavigate={navigate} />

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><span className="crumb-sep">/</span><strong>{pageTitle}</strong></div>
          <WorkflowStepper completed={completedSteps} current={currentStep} />
          <span className="local-pill" title="Os arquivos são processados apenas neste computador."><span className="online-dot" /> LOCAL</span>
        </header>

        {activeNav === 'Configurações' ? (
          <SettingsPage />
        ) : activeNav === 'Relatórios' ? (
          <HistoryPage
            entries={executionHistory}
            busy={historyBusy}
            error={historyError}
            executionError={executionError}
            executionBusy={executionBusy}
            rollbackBusy={rollbackBusy}
            resumingRunId={historyActionRunId}
            progress={executionProgress}
            onRefresh={() => void refreshExecutionHistory()}
            onResume={(entry) => void resumeHistoryExecution(entry)}
            onRollback={(entry) => void rollbackHistoryExecution(entry)}
            onCancelResume={(runId) => void window.kageShelf.cancelOrganizationExecution(runId)}
            onDismissError={() => setHistoryError('')}
            onDismissExecutionError={() => setExecutionError('')}
            onGoHome={() => setActiveNav('Início')}
          />
        ) : activeNav === 'Plano' ? (
          <PlanPage
            hasPreview={Boolean(result)}
            plan={organizationPlan}
            planBusy={planBusy}
            planError={planError}
            planNotice={planNotice}
            filter={planFilter}
            previewIsCurrent={planPreviewIsCurrent}
            blockers={planBlockers}
            canApprove={canApproveCurrentPlan}
            executionBusy={executionBusy}
            executionProgress={executionProgress}
            executionResult={executionResult}
            executionError={executionError}
            rollbackBusy={rollbackBusy}
            rollbackResult={rollbackResult}
            resumingRunId={historyActionRunId}
            onFilterChange={setPlanFilter}
            onGenerate={() => void generateOrganizationPlan()}
            onRevalidate={() => void revalidateOrganizationPlan()}
            onApprove={() => void approveOrganizationPlan()}
            onExecute={() => void executeApprovedOrganizationPlan()}
            onCancel={() => void cancelActiveExecution()}
            onRollback={() => void rollbackLastExecution()}
            onGoPreview={() => { setActiveNav('Prévia'); if (result && rowCounts.needsReview > 0) setFilter('review') }}
            onGoHome={() => setActiveNav('Início')}
            onDismissPlanError={() => setPlanError('')}
            onDismissPlanNotice={() => setPlanNotice('')}
            onDismissExecutionError={() => setExecutionError('')}
          />
        ) : (
          <section className="page-content">
            <div className="page-heading">
              <div>
                <div className="eyebrow">ORGANIZAÇÃO DE ANIMES PARA JELLYFIN</div>
                <h1>{activeNav === 'Prévia' ? 'Prévia da biblioteca' : 'Sua biblioteca, sob controle.'}</h1>
                <p>{activeNav === 'Prévia' ? 'Revise a identificação e os nomes propostos antes de qualquer operação.' : 'Analise os arquivos e prepare uma estrutura organizada para o Jellyfin.'}</p>
              </div>
              <div className="read-only-tag"><CircleDot size={14} strokeWidth={1.8} aria-hidden="true" /> PRÉVIA SOMENTE LEITURA</div>
            </div>

            <section className="paths-card">
              <div className="path-field">
                <label htmlFor="sourcePath"><span className="field-icon"><FolderOpen size={14} strokeWidth={1.8} aria-hidden="true" /></span> Pasta de origem <em>nunca é alterada</em></label>
                <div className="path-control">
                  <input id="sourcePath" value={sourcePath} disabled={executionBusy} onChange={(event) => { invalidateAnalysisRequest(); setSourcePath(event.target.value); setDestinationPath(''); setDestinationIsAutomatic(true); resetSourceContext() }} onKeyDown={(event) => { if (event.key === 'Enter' && sourcePath.trim() && !busy) void analyze() }} placeholder="Selecione a pasta que contém os episódios…" spellCheck={false} />
                  <button className="button button-secondary browse-button" onClick={() => void pickSource()} disabled={executionBusy}>Explorar</button>
                </div>
              </div>
              <div className="path-divider"><ArrowRight size={17} strokeWidth={1.7} aria-hidden="true" /></div>
              <div className="path-field">
                <label htmlFor="destinationPath"><span className="field-icon output-icon"><Folder size={14} strokeWidth={1.8} aria-hidden="true" /></span> Pasta de destino <em>{destinationIsAutomatic ? 'sugerida automaticamente' : 'escolhida por você'}</em></label>
                <div className="path-control">
                  <input id="destinationPath" value={destinationPath} disabled={executionBusy} onChange={(event) => { invalidateAnalysisRequest(); setDestinationPath(event.target.value); setDestinationIsAutomatic(false); setResult(null); setBaseResult(null); setSelectedRow(null) }} placeholder="A pasta de saída será sugerida aqui…" spellCheck={false} />
                  <button className="button button-secondary browse-button" onClick={() => void pickDestination()} disabled={executionBusy}>Explorar</button>
                </div>
              </div>
              <button className="button button-primary analyze-button" onClick={() => void analyze()} disabled={busy || executionBusy || !sourcePath.trim()}>
                <span className="button-icon">{busy ? <RefreshCw size={16} className="spin-icon" aria-hidden="true" /> : <Search size={16} aria-hidden="true" />}</span>{busy ? 'Analisando…' : result ? 'Reanalisar' : 'Analisar arquivos'}
              </button>
            </section>

            {error && <Alert tone="error" title="Não foi possível analisar" onClose={() => setError('')}>{error}</Alert>}
            {notice && !error && <Alert tone="info" onClose={() => setNotice('')}>{notice}</Alert>}

            {result ? (
              <>
                <div className="stats-grid">
                  <div className="stat-card"><div className="stat-icon icon-purple"><FolderOpen size={21} strokeWidth={1.8} aria-hidden="true" /></div><div className="stat-body"><strong>{result.videoCount}</strong><span>Vídeos encontrados</span></div><div className="stat-foot">{rowCounts.excluded > 0 ? `${rowCounts.excluded} ignorado(s) manualmente` : 'Arquivos de vídeo'}</div></div>
                  <div className="stat-card"><div className="stat-icon icon-green"><FileText size={21} strokeWidth={1.8} aria-hidden="true" /></div><div className="stat-body"><strong>{result.subtitleCount}</strong><span>Legendas encontradas</span></div><div className="stat-foot">Incluídas no plano quando pareadas</div></div>
                  <div className="stat-card"><div className="stat-icon icon-blue"><HardDrive size={21} strokeWidth={1.8} aria-hidden="true" /></div><div className="stat-body"><strong>{formatBytes(result.totalVideoBytes)}</strong><span>Tamanho total dos vídeos</span></div><div className="stat-foot">Leitura concluída</div></div>
                  <button className={`stat-card stat-card-action ${filter === 'review' ? 'stat-card-active' : ''}`} onClick={() => setFilter(filter === 'review' ? 'all' : 'review')} disabled={rowCounts.needsReview === 0} aria-pressed={filter === 'review'}>
                    <div className="stat-icon icon-amber"><CheckCircle2 size={21} strokeWidth={1.8} aria-hidden="true" /></div>
                    <div className="stat-body"><strong>{rowCounts.identified}<small> / {result.videoCount - rowCounts.excluded}</small></strong><span>Identificados</span></div>
                    <div className="stat-foot">{rowCounts.needsReview ? `${rowCounts.needsReview} exigem revisão · ${filter === 'review' ? 'mostrar todos' : 'filtrar'}` : 'Nenhuma revisão pendente'}</div>
                  </button>
                </div>

                <div className="work-grid">
                  <PreviewTable
                    result={result}
                    rows={visibleRows}
                    selectedId={selectedRow?.id ?? null}
                    search={search}
                    filter={filter}
                    onSearchChange={setSearch}
                    onFilterChange={setFilter}
                    onSelect={selectPreviewRow}
                  />

                  <aside className="right-column">
                    {selectedRow ? (
                      <CorrectionPanel
                        key={selectedRow.id}
                        row={selectedRow}
                        busy={correctionBusy}
                        disabled={executionBusy}
                        error={correctionError}
                        pendingCount={pendingRows.filter((row) => row.id !== selectedRow.id).length}
                        onSave={(draft) => void saveManualCorrection(draft)}
                        onRemove={() => void removeManualCorrection()}
                        onNextPending={() => selectNextPendingRow(result.rows, selectedRow.id)}
                        onClose={() => selectPreviewRow(null)}
                        onError={setCorrectionError}
                      />
                    ) : (
                      <ReviewQueueCard pendingCount={pendingRows.length} onStart={() => selectNextPendingRow(result.rows, null)} />
                    )}
                    <SeriesCard result={result} anime={selectedAnime} />
                    <AniListPanel
                      query={aniListQuery}
                      results={aniListResults}
                      selected={selectedAnime}
                      busy={aniListBusy}
                      disabled={executionBusy}
                      canAssociate={Boolean(baseResult)}
                      error={aniListError}
                      notice={aniListNotice}
                      episodeCount={new Set(result.rows.filter((row) => row.contentKind === 'episode' && row.episode !== null).map((row) => `${row.season}:${row.episode}`)).size}
                      onQueryChange={(value) => { setAniListQuery(value); setAniListError(''); setAniListNotice(''); setAniListResults([]) }}
                      onSearch={() => void searchAniList()}
                      onChoose={(anime) => void chooseAniListAnime(anime)}
                      onClear={() => void clearAniListAnime()}
                      onOpenPage={(animeId) => void window.kageShelf.openAniListPage(animeId)}
                    />
                    <DestinationTree result={result} />
                  </aside>
                </div>

                {result.warnings.length > 0 && <section className="warnings-card"><div className="warnings-heading"><span><ShieldCheck size={14} strokeWidth={1.9} aria-hidden="true" /></span><div><h3>Observações da análise</h3><p>Leia estes pontos antes de confiar na prévia.</p></div></div><ul>{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></section>}
              </>
            ) : (
              <div className="welcome-grid">
                <div className="welcome-main"><EmptyState onPick={() => void pickSource()} /></div>
                <aside className="welcome-side">
                  <div className="side-card quick-card">
                    <h3>Como funciona</h3>
                    <ol className="quick-list">
                      {howItWorks.map(([title, text], index) => <li key={title}><span className="quick-icon">{String(index + 1).padStart(2, '0')}</span><span><b>{title}.</b> {text}</span></li>)}
                    </ol>
                  </div>
                  <div className="side-card release-card">
                    <div className="release-symbol"><ShieldCheck size={17} strokeWidth={1.8} aria-hidden="true" /></div>
                    <h3>Seguro por padrão</h3>
                    <p>Nada é movido nem renomeado na origem. Destinos existentes nunca são sobrescritos, e uma cópia interrompida pode ser retomada ou revertida pelo histórico.</p>
                  </div>
                </aside>
              </div>
            )}

            <footer className="bottom-bar">
              <div className="bottom-hint"><span className="hint-dot" /> <span>{result && rowCounts.needsReview > 0 ? `${rowCounts.needsReview} arquivo(s) precisam de revisão antes da aprovação do plano.` : 'Seus arquivos permanecem no computador.'}</span></div>
              <div className="bottom-actions">
                {organizationPlan && <button className="button button-secondary" onClick={() => setActiveNav('Plano')}>Ver plano</button>}
                <button className="button button-primary" onClick={() => void generateOrganizationPlan()} disabled={!result || planBusy || executionBusy}><ClipboardList size={15} aria-hidden="true" /> {planBusy ? 'Gerando plano…' : organizationPlan ? 'Regenerar plano' : 'Gerar plano'} <span className="button-next"><ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" /></span></button>
              </div>
            </footer>
          </section>
        )}
      </main>
      {confirmDialog}
    </div>
  )
}
