import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { ExecutionProgress, KageShelfApi } from '../../../shared/types'
import { FolderPicker } from '../components/FolderPicker'

export interface FolderListing {
  path: string | null
  parent: string | null
  roots: string[]
  entries: { name: string; path: string }[]
}

async function call<T>(command: string, ...args: unknown[]): Promise<T> {
  const response = await fetch(`/api/call/${command}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-KageShelf': '1' },
    credentials: 'same-origin',
    body: JSON.stringify({ args })
  })
  if (response.status === 401) {
    window.location.assign('/login')
    throw new Error('Sua sessão expirou. Faça login novamente.')
  }
  const body = await response.json().catch(() => ({})) as { result?: T; error?: string }
  if (!response.ok) throw new Error(body.error ?? `Falha na comunicação com o servidor (${response.status}).`)
  return body.result as T
}

const progressListeners = new Set<(progress: ExecutionProgress) => void>()
let events: EventSource | null = null

function subscribeProgress(callback: (progress: ExecutionProgress) => void): () => void {
  progressListeners.add(callback)
  if (!events) {
    events = new EventSource('/api/events')
    events.onmessage = (message) => {
      const progress = JSON.parse(message.data) as ExecutionProgress
      for (const listener of progressListeners) listener(progress)
    }
  }
  return () => {
    progressListeners.delete(callback)
    if (progressListeners.size === 0 && events) {
      events.close()
      events = null
    }
  }
}

const browseFolders = (folderPath?: string | null) => call<FolderListing>('browseFolders', folderPath ?? null)

function pickFolder(initialPath?: string): Promise<string | null> {
  return new Promise((resolve) => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const done = (folderPath: string | null) => {
      root.unmount()
      host.remove()
      resolve(folderPath)
    }
    root.render(createElement(FolderPicker, { initialPath, browse: browseFolders, onDone: done }))
  })
}

/** window.kageShelf for the browser: the same commands, sent to the KageShelf server. */
export function createWebApi(): KageShelfApi {
  return {
    selectDirectory: (initialPath) => pickFolder(initialPath),
    defaultDestination: (sourcePath) => call('defaultDestination', sourcePath),
    scan: (sourcePath, destinationPath) => call('scan', sourcePath, destinationPath),
    buildOrganizationPlan: (result, aniListId) => call('buildOrganizationPlan', result, aniListId ?? null),
    validateOrganizationPlan: (plan) => call('validateOrganizationPlan', plan),
    approveOrganizationPlan: (planId, signature) => call('approveOrganizationPlan', planId, signature),
    executeOrganizationPlan: (planId, mode) => call('executeOrganizationPlan', planId, mode ?? 'copy'),
    cancelOrganizationExecution: (planId) => call('cancelOrganizationExecution', planId),
    onExecutionProgress: subscribeProgress,
    rollbackOrganizationExecution: (runId) => call('rollbackOrganizationExecution', runId),
    listOrganizationExecutionHistory: () => call('listOrganizationExecutionHistory'),
    resumeOrganizationExecution: (runId) => call('resumeOrganizationExecution', runId),
    searchAniList: (query) => call('searchAniList', query),
    openAniListPage: async (animeId) => {
      if (!Number.isSafeInteger(animeId) || animeId <= 0) throw new Error('Identificador de anime inválido.')
      window.open(`https://anilist.co/anime/${animeId}`, '_blank', 'noopener,noreferrer')
    },
    defaultDestinationForAnime: (sourcePath, title, year, kind) => call('defaultDestinationForAnime', sourcePath, title, year, kind ?? 'series'),
    getAniListAssociation: (sourcePath) => call('getAniListAssociation', sourcePath),
    saveAniListAssociation: (sourcePath, anime) => call('saveAniListAssociation', sourcePath, anime),
    removeAniListAssociation: (sourcePath) => call('removeAniListAssociation', sourcePath),
    getEpisodeCorrections: (sourcePath) => call('getEpisodeCorrections', sourcePath),
    saveEpisodeCorrection: (sourcePath, correction) => call('saveEpisodeCorrection', sourcePath, correction),
    removeEpisodeCorrection: (sourcePath, relativePath) => call('removeEpisodeCorrection', sourcePath, relativePath)
  }
}
