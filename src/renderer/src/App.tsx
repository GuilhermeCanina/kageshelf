import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, FolderOpen, FolderSearch, RefreshCw } from 'lucide-react'
import type { CSSProperties } from 'react'
import type { EpisodeCorrection, ExecutionHistoryEntry, ExecutionMode, ExecutionProgress, ExecutionResult, RollbackResult, ScanResult, PreviewRow, OrganizationPlan } from '../../shared/types'
import type { AniListAnime } from '../../shared/anilistTypes'
import { aniListYear, applyAniListMetadataToPreview, applyEpisodeCorrectionsToPreview, countPreviewRows, preferredAniListTitle, revalidatePreview } from '../../shared/previewMetadata'
import { planBlockerMessages, planCanBeApproved, previewSignature } from '../../shared/organizationPlan'
import { Alert, useConfirm } from './components/ui'
import { InfoBar, Sidebar, type NavItem } from './components/Shell'
import { filterPreviewRows, PreviewTable, rowNeedsReview, type PreviewFilter } from './components/PreviewTable'
import { CorrectionPanel, type CorrectionDraft } from './components/CorrectionPanel'
import { AniListPanel, DestinationTree, SeriesHero } from './components/LibraryPanels'
import { PlanPage, type PlanFilter } from './pages/PlanPage'
import { HistoryPage } from './pages/HistoryPage'
import { SettingsPage } from './pages/SettingsPage'
import { errorMessage, formatBytes } from './lib/format'
import { accentFromHex } from './lib/accent'

export default function App() {
  const [activeNav, setActiveNav] = useState<NavItem>('Arquivos')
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
  // On a server the downloads and the library share a disk, so moving avoids duplicate files.
  const [executionMode, setExecutionMode] = useState<ExecutionMode>(() => document.documentElement.dataset.mode === 'web' ? 'move' : 'copy')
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
  useEffect(() => { if (activeNav === 'Histórico') void refreshExecutionHistory() }, [activeNav])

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
              aniListYear(association.anime),
              association.anime.format === 'MOVIE' ? 'movie' : 'series'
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
      if (shownPreview.rows.length > 0) setActiveNav('Arquivos')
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
      setPlanError('A prévia mudou desde a geração deste plano. Gere um novo plano antes de executar.')
      return
    }
    if (!organizationPlan.validation?.fresh) {
      setPlanError('Revalide o plano antes de executar.')
      return
    }
    const plan = organizationPlan
    const mode = executionMode
    const confirmed = await confirm(mode === 'move' ? {
      title: 'Mover os arquivos?',
      body: <><p>Serão movidos <b>{plan.items.length} arquivo(s)</b> ({formatBytes(plan.summary.totalBytes)}) para:</p><code className="modal-path">{plan.destinationPath}</code><p>Cada arquivo é conferido por SHA-256 e sai da pasta de origem. No mesmo disco, nada é duplicado. “Reverter” devolve os arquivos para a origem com o nome original.</p></>,
      confirmLabel: 'Mover arquivos'
    } : {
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
      const outcome = await window.kageShelf.executeOrganizationPlan(plan.id, mode)
      setExecutionResult(outcome)
      setOrganizationPlan((current) => current && current.id === outcome.planId ? { ...current, approvedAt: null, validation: { checkedAt: new Date().toISOString(), fresh: false, issues: ['A execução alterou o destino; gere e valide um novo plano antes de outra operação.'] } } : current)
      if (outcome.status === 'cancelled') setPlanNotice(`Execução cancelada após ${outcome.mode === 'move' ? 'mover' : 'copiar'} ${outcome.copiedFiles} arquivo(s). Os arquivos concluídos foram preservados.`)
      else if (outcome.status !== 'completed') setExecutionError(outcome.errors.join(' ') || 'A execução terminou com falha. Confira o registro antes de tentar novamente.')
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
    setPlanNotice('Cancelamento solicitado. O arquivo atual será interrompido de forma controlada.')
  }

  async function rollbackLastExecution(): Promise<void> {
    if (!executionResult?.rollbackAvailable || rollbackBusy) return
    const confirmed = await confirm({
      title: 'Reverter esta execução?',
      body: executionResult.mode === 'move'
        ? <p>Os arquivos movidos voltam para a pasta de origem com o nome original. Arquivos alterados depois da execução, ou cujo caminho original esteja ocupado, são preservados.</p>
        : <p>Só serão removidos arquivos criados por ela que ainda correspondam ao conteúdo verificado. Arquivos alterados depois da cópia são preservados.</p>,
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
          aniListYear(anime),
          anime.format === 'MOVIE' ? 'movie' : 'series'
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
      setAniListNotice('')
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
      setAniListNotice('')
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

  const navCounts: Partial<Record<NavItem, number>> = {}
  if (result) navCounts['Arquivos'] = result.videoCount
  if (organizationPlan) navCounts['Plano'] = organizationPlan.summary.total
  const pathLocked = executionBusy
  const accent = accentFromHex(selectedAnime?.coverImage.color)
  const accentStyle = { '--accent': accent.accent, '--accent-soft': accent.soft, '--accent-line': accent.line } as CSSProperties

  const pathFields = (
    <>
      <label className="path-field" htmlFor="sourcePath">
        <span className="path-label">Origem</span>
        <input id="sourcePath" value={sourcePath} disabled={pathLocked} onChange={(event) => { invalidateAnalysisRequest(); setSourcePath(event.target.value); setDestinationPath(''); setDestinationIsAutomatic(true); resetSourceContext() }} onKeyDown={(event) => { if (event.key === 'Enter' && sourcePath.trim() && !busy) void analyze() }} placeholder="Pasta com os episódios" spellCheck={false} />
        <button className="icon-button" type="button" onClick={() => void pickSource()} disabled={pathLocked} title="Escolher pasta de origem" aria-label="Escolher pasta de origem"><FolderOpen size={15} aria-hidden="true" /></button>
      </label>
      <ArrowRight className="path-arrow" size={15} aria-hidden="true" />
      <label className="path-field" htmlFor="destinationPath">
        <span className="path-label">Destino</span>
        <input id="destinationPath" value={destinationPath} disabled={pathLocked} onChange={(event) => { invalidateAnalysisRequest(); setDestinationPath(event.target.value); setDestinationIsAutomatic(false); setResult(null); setBaseResult(null); setSelectedRow(null) }} placeholder={destinationIsAutomatic ? 'Sugerido após a análise' : ''} spellCheck={false} />
        <button className="icon-button" type="button" onClick={() => void pickDestination()} disabled={pathLocked} title="Escolher pasta de destino" aria-label="Escolher pasta de destino"><FolderOpen size={15} aria-hidden="true" /></button>
      </label>
    </>
  )

  return (
    <div className="app" style={accentStyle}>
      <Sidebar active={activeNav} counts={navCounts} onNavigate={navigate} />

      <main className="main">
        {activeNav === 'Configurações' ? (
          <SettingsPage />
        ) : activeNav === 'Histórico' ? (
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
            executionMode={executionMode}
            onExecutionModeChange={setExecutionMode}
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
            onGoPreview={() => { setActiveNav('Arquivos'); if (result && rowCounts.needsReview > 0) setFilter('review') }}
            onDismissPlanError={() => setPlanError('')}
            onDismissPlanNotice={() => setPlanNotice('')}
            onDismissExecutionError={() => setExecutionError('')}
          />
        ) : result ? (
          <div className="page">
            <SeriesHero
              result={result}
              anime={selectedAnime}
              identified={rowCounts.identified}
              pending={rowCounts.needsReview}
              paths={pathFields}
              actions={(
                <>
                  <button className="button button-ghost" onClick={() => void analyze()} disabled={busy || executionBusy || !sourcePath.trim()} title="Ler a pasta de novo"><RefreshCw size={15} className={busy ? 'spin' : undefined} aria-hidden="true" /> {busy ? 'Analisando…' : 'Analisar'}</button>
                  {organizationPlan && <button className="button button-ghost" onClick={() => setActiveNav('Plano')}>Abrir plano</button>}
                  <button className="button button-primary" onClick={() => void generateOrganizationPlan()} disabled={planBusy || executionBusy}>{planBusy ? 'Gerando…' : organizationPlan ? 'Gerar plano de novo' : 'Gerar plano'} <ArrowRight size={15} aria-hidden="true" /></button>
                </>
              )}
            />

            {error && <Alert tone="error" title="Não foi possível analisar" onClose={() => setError('')}>{error}</Alert>}
            {notice && !error && <Alert tone="info" onClose={() => setNotice('')}>{notice}</Alert>}
            {pendingRows.length > 0 && !selectedRow && (
              <InfoBar tone="warn" action={<button className="button button-small" onClick={() => selectNextPendingRow(result.rows, null)}>Revisar agora</button>}>
                {pendingRows.length === 1 ? '1 arquivo precisa' : `${pendingRows.length} arquivos precisam`} de revisão antes de o plano poder ser aprovado.
              </InfoBar>
            )}

            <div className="workspace">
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
              <aside className="inspector">
                {selectedRow && (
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
                )}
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
                {result.warnings.length > 0 && (
                  <section className="pane-section">
                    <div className="section-head"><h3>Observações</h3></div>
                    <ul className="plain-list">{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
                  </section>
                )}
              </aside>
            </div>
          </div>
        ) : (
          <div className="page page-center">
            <section className="start-card">
              <div className="start-icon"><FolderSearch size={26} strokeWidth={1.8} aria-hidden="true" /></div>
              <h1>Organizar uma série</h1>
              <p>Escolha a pasta com os episódios. O KageShelf mostra como tudo ficaria no Jellyfin, e nenhum arquivo é tocado antes de você aprovar o plano.</p>
              <div className="start-paths">{pathFields}</div>
              {error && <Alert tone="error" title="Não foi possível analisar" onClose={() => setError('')}>{error}</Alert>}
              <div className="start-actions">
                <button className="button button-ghost" onClick={() => void pickSource()} disabled={pathLocked}><FolderOpen size={15} aria-hidden="true" /> Escolher pasta</button>
                <button className="button button-primary" onClick={() => void analyze()} disabled={busy || executionBusy || !sourcePath.trim()}>{busy ? 'Analisando…' : 'Analisar'} <ArrowRight size={15} aria-hidden="true" /></button>
              </div>
            </section>
          </div>
        )}
      </main>
      {confirmDialog}
    </div>
  )
}
