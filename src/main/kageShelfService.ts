import path from 'node:path'
import { scanLibrary } from './scanEngine'
import { buildOrganizationPlan, validateOrganizationPlan } from './organizationPlan'
import {
  executeOrganizationPlan,
  listOrganizationExecutionHistory,
  markInterruptedExecutionJournals,
  resumeOrganizationExecution,
  rollbackOrganizationExecution
} from './organizationExecution'
import { searchAniListAnime } from './anilist'
import { deleteStoredAssociation, getStoredAssociation, saveStoredAssociation } from './associationStore'
import { deleteStoredEpisodeCorrection, getStoredEpisodeCorrections, saveStoredEpisodeCorrection } from './episodeCorrectionStore'
import { planBlockerMessages, planCanBeApproved } from '../shared/organizationPlan'
import { safeSeriesName } from '../shared/previewMetadata'
import { seriesFolderLabel, seriesNameFromFolder } from '../shared/seriesName'
import type { ExecutionProgress, OrganizationPlan, ScanResult } from '../shared/types'

export interface KageShelfServiceOptions {
  /** Directory for associations, corrections and execution journals. */
  userDataPath: string
  /** Receives copy progress for the active execution. */
  onProgress: (progress: ExecutionProgress) => void
  /**
   * Called with every library path the client sends before it is used.
   * The desktop app accepts any path; the server limits paths to its mounted folders.
   */
  assertAllowedPath?: (absolutePath: string) => Promise<void> | void
  /**
   * Jellyfin library folder (for example ".../TV Shows"). When set, each series
   * goes to "<library>/<Series (year)>" instead of a "[Jellyfin]" folder next to the source.
   */
  libraryPath?: string
  /** Jellyfin movie library folder (for example ".../Filmes"), used for AniList movies. */
  movieLibraryPath?: string
  /** Folders a move may empty but must never remove (the mounted folders on the server). */
  keepFolders?: string[]
}

/**
 * The application commands shared by the Electron window and the web server.
 * Arguments arrive from a renderer, so every one is validated here.
 */
export function createKageShelfService(options: KageShelfServiceOptions) {
  const { userDataPath, onProgress } = options
  const assertAllowedPath = async (value: string) => {
    if (options.assertAllowedPath) await options.assertAllowedPath(path.resolve(value))
  }
  const associationFilePath = path.join(userDataPath, 'anime-associations.json')
  const correctionFilePath = path.join(userDataPath, 'episode-corrections.json')
  const resolveOptional = (value?: string) => value?.trim() ? path.resolve(value.trim()) : null
  const libraryPath = resolveOptional(options.libraryPath)
  const movieLibraryPath = resolveOptional(options.movieLibraryPath)
  const libraries = [libraryPath, movieLibraryPath].filter((entry): entry is string => Boolean(entry))
  const executionOptions = { keepFolders: [...(options.keepFolders ?? []), ...libraries] }
  const libraryFor = (kind: unknown) => kind === 'movie' ? movieLibraryPath ?? libraryPath : libraryPath
  const titleFolder = (source: string, label: string, kind: unknown = 'series') => {
    const library = libraryFor(kind)
    return library ? path.join(library, label) : path.join(path.dirname(source), `${label} [Jellyfin]`)
  }
  const labelFromSource = (source: string) => safeSeriesName(seriesFolderLabel(seriesNameFromFolder(path.basename(source))))

  function defaultDestination(sourcePath: unknown): string {
    if (typeof sourcePath !== 'string' || !sourcePath.trim()) return ''
    const resolved = path.resolve(sourcePath.trim())
    return titleFolder(resolved, labelFromSource(resolved))
  }

  const issuedPlans = new Map<string, OrganizationPlan>()
  let activeExecutionPlanId: string | null = null
  let activeRollbackRunId: string | null = null
  const cancelledPlanIds = new Set<string>()

  return {
    /** Journals still marked running belong to a previous process. */
    async init(): Promise<void> {
      await markInterruptedExecutionJournals(userDataPath).catch(() => undefined)
    },

    defaultDestination,

    /** kind "movie" sends AniList movies to the movie library when one is configured. */
    destinationForAnime(sourcePath: unknown, title: unknown, year: unknown, kind: unknown = 'series'): string {
      if (typeof sourcePath !== 'string' || !sourcePath.trim()) throw new Error('Selecione uma pasta de origem primeiro.')
      if (typeof title !== 'string' || !title.trim() || title.length > 200) throw new Error('Título inválido para sugerir a pasta de destino.')
      if (year !== null && year !== undefined && (typeof year !== 'number' || !Number.isInteger(year) || year < 1900 || year > 2200)) {
        throw new Error('Ano inválido para sugerir a pasta de destino.')
      }
      const source = path.resolve(sourcePath.trim())
      const safeTitle = safeSeriesName(title)
      const folderLabel = typeof year === 'number' ? `${safeTitle} (${year})` : safeTitle
      return titleFolder(source, folderLabel, kind)
    },

    async scan(sourcePath: unknown, destinationPath: unknown): Promise<ScanResult> {
      if (typeof sourcePath !== 'string' || typeof destinationPath !== 'string') {
        throw new Error('Informe caminhos válidos para origem e destino.')
      }
      if (sourcePath.trim()) await assertAllowedPath(sourcePath.trim())
      if (destinationPath.trim()) await assertAllowedPath(destinationPath.trim())
      let target = destinationPath
      if (sourcePath.trim()) {
        const chosen = destinationPath.trim() ? path.resolve(destinationPath.trim()) : null
        // Choosing a library itself (TV Shows, Filmes) means "put this title inside it".
        if (chosen && libraries.includes(chosen)) target = path.join(chosen, labelFromSource(path.resolve(sourcePath.trim())))
        else if (!chosen && libraryPath) target = defaultDestination(sourcePath)
      }
      const result = await scanLibrary(sourcePath, target)
      // The default destination is derived from the source, so check it too.
      await assertAllowedPath(result.destinationPath)
      return result
    },

    async buildPlan(scanResult: unknown, aniListId: unknown): Promise<OrganizationPlan> {
      if (!scanResult || typeof scanResult !== 'object') throw new Error('Analise a biblioteca antes de gerar um plano.')
      const candidate = scanResult as Partial<ScanResult>
      if (candidate.mode !== 'read-only-preview' || typeof candidate.sourcePath !== 'string' || typeof candidate.destinationPath !== 'string' || !Array.isArray(candidate.rows)) {
        throw new Error('A prévia recebida não é válida para gerar um plano.')
      }
      if (aniListId !== null && aniListId !== undefined && (typeof aniListId !== 'number' || !Number.isSafeInteger(aniListId) || aniListId <= 0)) {
        throw new Error('ID do AniList inválido para registrar no plano.')
      }
      await assertAllowedPath(candidate.sourcePath)
      await assertAllowedPath(candidate.destinationPath)
      const plan = await buildOrganizationPlan(candidate as ScanResult, typeof aniListId === 'number' ? aniListId : null)
      issuedPlans.set(plan.id, plan)
      while (issuedPlans.size > 40) issuedPlans.delete(issuedPlans.keys().next().value as string)
      return plan
    },

    async validatePlan(plan: unknown) {
      if (!plan || typeof plan !== 'object') throw new Error('Não há plano válido para revalidar.')
      const candidate = plan as Partial<OrganizationPlan>
      if (typeof candidate.id !== 'string' || typeof candidate.previewSignature !== 'string') throw new Error('Identificador de plano inválido.')
      const canonical = issuedPlans.get(candidate.id)
      if (!canonical || canonical.previewSignature !== candidate.previewSignature) throw new Error('Este plano não foi emitido por esta sessão. Gere um plano novo.')
      const validation = await validateOrganizationPlan(canonical)
      canonical.validation = validation
      canonical.approvedAt = null
      return validation
    },

    async approvePlan(planId: unknown, previewSignature: unknown) {
      if (typeof planId !== 'string' || typeof previewSignature !== 'string') throw new Error('Dados de aprovação inválidos.')
      const canonical = issuedPlans.get(planId)
      if (!canonical || canonical.previewSignature !== previewSignature) throw new Error('Este plano não corresponde à prévia atual. Gere-o novamente.')
      const validation = await validateOrganizationPlan(canonical)
      canonical.validation = validation
      if (!validation.fresh) throw new Error(`O plano está desatualizado: ${validation.issues.join(' ')}`)
      const blockers = planBlockerMessages(canonical, canonical.previewSignature)
      if (blockers.length || !planCanBeApproved(canonical, canonical.previewSignature)) throw new Error(`O plano não pode ser aprovado: ${blockers.join(' ')}`)
      canonical.approvedAt = new Date().toISOString()
      return { validation, approvedAt: canonical.approvedAt }
    },

    async execute(planId: unknown, mode: unknown = 'copy') {
      if (typeof planId !== 'string') throw new Error('Identificador do plano inválido.')
      if (mode !== 'copy' && mode !== 'move') throw new Error('Modo de execução inválido.')
      if (activeExecutionPlanId || activeRollbackRunId) throw new Error('Já existe uma operação de organização ou reversão em andamento.')
      const canonical = issuedPlans.get(planId)
      if (!canonical || !canonical.approvedAt) throw new Error('Aprove o plano nesta sessão antes de executá-lo.')
      activeExecutionPlanId = planId
      cancelledPlanIds.delete(planId)
      try {
        return await executeOrganizationPlan(canonical, userDataPath, onProgress, () => cancelledPlanIds.has(planId), mode, executionOptions)
      } finally {
        const finishedPlan = issuedPlans.get(planId)
        if (finishedPlan) finishedPlan.approvedAt = null
        activeExecutionPlanId = null
        cancelledPlanIds.delete(planId)
      }
    },

    cancel(planId: unknown): void {
      if (typeof planId === 'string' && planId === activeExecutionPlanId) cancelledPlanIds.add(planId)
    },

    async rollback(runId: unknown) {
      if (activeExecutionPlanId || activeRollbackRunId) throw new Error('Aguarde a operação atual terminar antes de reverter arquivos.')
      if (typeof runId !== 'string') throw new Error('Identificador da execução inválido.')
      activeRollbackRunId = runId
      try {
        return await rollbackOrganizationExecution(userDataPath, runId)
      } finally {
        activeRollbackRunId = null
      }
    },

    history() {
      return listOrganizationExecutionHistory(userDataPath)
    },

    async resume(runId: unknown) {
      if (typeof runId !== 'string') throw new Error('Identificador da execução inválido.')
      if (activeExecutionPlanId || activeRollbackRunId) throw new Error('Já existe uma operação de organização ou reversão em andamento.')
      activeExecutionPlanId = runId
      cancelledPlanIds.delete(runId)
      try {
        return await resumeOrganizationExecution(userDataPath, runId, onProgress, () => cancelledPlanIds.has(runId), executionOptions)
      } finally {
        activeExecutionPlanId = null
        cancelledPlanIds.delete(runId)
      }
    },

    async getAssociation(sourcePath: unknown) {
      if (typeof sourcePath !== 'string' || !sourcePath.trim()) return null
      return getStoredAssociation(associationFilePath, sourcePath)
    },

    async saveAssociation(sourcePath: unknown, anime: unknown) {
      if (typeof sourcePath !== 'string' || !sourcePath.trim()) throw new Error('Selecione a pasta de origem antes de associar um anime.')
      return saveStoredAssociation(associationFilePath, sourcePath, anime)
    },

    async deleteAssociation(sourcePath: unknown): Promise<void> {
      if (typeof sourcePath !== 'string' || !sourcePath.trim()) return
      await deleteStoredAssociation(associationFilePath, sourcePath)
    },

    async getCorrections(sourcePath: unknown) {
      if (typeof sourcePath !== 'string' || !sourcePath.trim()) return []
      return getStoredEpisodeCorrections(correctionFilePath, sourcePath)
    },

    async saveCorrection(sourcePath: unknown, correction: unknown) {
      if (typeof sourcePath !== 'string' || !sourcePath.trim()) throw new Error('Selecione a pasta de origem antes de salvar uma correção.')
      return saveStoredEpisodeCorrection(correctionFilePath, sourcePath, correction)
    },

    async deleteCorrection(sourcePath: unknown, relativePath: unknown): Promise<void> {
      if (typeof sourcePath !== 'string' || !sourcePath.trim()) return
      if (typeof relativePath !== 'string') throw new Error('Caminho relativo inválido para remover a correção.')
      await deleteStoredEpisodeCorrection(correctionFilePath, sourcePath, relativePath)
    },

    searchAniList(query: unknown) {
      if (typeof query !== 'string') throw new Error('Informe o nome do anime para a pesquisa.')
      return searchAniListAnime(query)
    }
  }
}

export type KageShelfService = ReturnType<typeof createKageShelfService>

/** Validates an AniList id before it is turned into a URL. */
export function aniListPageUrl(animeId: unknown): string {
  if (typeof animeId !== 'number' || !Number.isSafeInteger(animeId) || animeId <= 0) {
    throw new Error('Identificador de anime inválido.')
  }
  return `https://anilist.co/anime/${animeId}`
}
