import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ExecutionProgress } from '../shared/types'
import { aniListPageUrl, createKageShelfService } from './kageShelfService'
import { resolveLegacyUserDataPath } from './userDataPath'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Keep using the prior app-data directory so associations, corrections and execution
// history remain available after the product is renamed.
app.setPath('userData', resolveLegacyUserDataPath(app.getPath('appData')))

let mainWindow: BrowserWindow | null = null
const hasSingleInstanceLock = app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      if (app.isReady()) createWindow()
      return
    }
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })
}

function assertTrustedRenderer(event: Electron.IpcMainInvokeEvent): void {
  if (!mainWindow || event.sender !== mainWindow.webContents) {
    throw new Error('Solicitação rejeitada: origem IPC não autorizada.')
  }

  const senderFrame = event.senderFrame
  const mainFrame = mainWindow.webContents.mainFrame
  if (!senderFrame || senderFrame.processId !== mainFrame.processId || senderFrame.routingId !== mainFrame.routingId) {
    throw new Error('Solicitação rejeitada: somente o frame principal pode chamar a API IPC.')
  }

  const actualUrl = senderFrame.url
  const expectedUrl = mainWindow.webContents.getURL()
  if (!actualUrl || !expectedUrl) throw new Error('Não foi possível validar a origem da solicitação.')

  // In development Vite can append a query string, so same-origin is allowed.
  const actual = new URL(actualUrl)
  const expected = new URL(expectedUrl)
  if (actual.protocol === 'file:') {
    if (actual.href !== expected.href) throw new Error('Solicitação rejeitada: documento inesperado.')
  } else if (actual.origin !== expected.origin) {
    throw new Error('Solicitação rejeitada: origem inesperada.')
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 600,
    title: `KageShelf ${app.getVersion()}`,
    backgroundColor: '#0e0e10',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const target = new URL(targetUrl)
      const current = new URL(mainWindow!.webContents.getURL())
      if (current.protocol === 'file:') {
        if (target.href !== current.href) event.preventDefault()
      } else if (target.protocol !== current.protocol || target.origin !== current.origin) {
        event.preventDefault()
      }
    } catch {
      event.preventDefault()
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

ipcMain.handle('dialog:select-directory', async (event, initialPath?: string) => {
  assertTrustedRenderer(event)
  const options: Electron.OpenDialogOptions = {
    title: 'Selecionar pasta',
    properties: ['openDirectory', 'dontAddToRecent']
  }
  if (typeof initialPath === 'string' && initialPath.trim() && existsSync(initialPath)) {
    options.defaultPath = initialPath
  }

  const result = await dialog.showOpenDialog(mainWindow!, options)
  return result.canceled ? null : result.filePaths[0] ?? null
})

const service = createKageShelfService({
  userDataPath: app.getPath('userData'),
  onProgress: (progress: ExecutionProgress) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('execution:progress', progress)
  }
})

/** Registers an IPC command that only the trusted main frame may call. */
function handle(channel: string, run: (...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, async (event, ...args: unknown[]) => {
    assertTrustedRenderer(event)
    return run(...args)
  })
}

handle('path:default-destination', (sourcePath) => service.defaultDestination(sourcePath))
handle('path:destination-for-anime', (sourcePath, title, year, kind) => service.destinationForAnime(sourcePath, title, year, kind))
handle('library:scan', (sourcePath, destinationPath) => service.scan(sourcePath, destinationPath))
handle('plan:build', (scanResult, aniListId) => service.buildPlan(scanResult, aniListId))
handle('plan:validate', (plan) => service.validatePlan(plan))
handle('plan:approve', (planId, previewSignature) => service.approvePlan(planId, previewSignature))
handle('execution:run', (planId, mode) => service.execute(planId, mode))
handle('execution:cancel', (planId) => service.cancel(planId))
handle('execution:rollback', (runId) => service.rollback(runId))
handle('execution:history', () => service.history())
handle('execution:resume', (runId) => service.resume(runId))
handle('association:get', (sourcePath) => service.getAssociation(sourcePath))
handle('association:save', (sourcePath, anime) => service.saveAssociation(sourcePath, anime))
handle('association:delete', (sourcePath) => service.deleteAssociation(sourcePath))
handle('episode-corrections:get', (sourcePath) => service.getCorrections(sourcePath))
handle('episode-corrections:save', (sourcePath, correction) => service.saveCorrection(sourcePath, correction))
handle('episode-corrections:delete', (sourcePath, relativePath) => service.deleteCorrection(sourcePath, relativePath))
handle('anilist:search', (query) => service.searchAniList(query))
handle('anilist:open-page', async (animeId) => {
  await shell.openExternal(aniListPageUrl(animeId))
})

if (hasSingleInstanceLock) app.whenReady().then(async () => {
  // Any journal still marked running belongs to a previous app process.
  await service.init()
  // Keep the legacy application ID so an NSIS update can replace the existing install.
  app.setAppUserModelId('com.jellyfinanimesupremo.app')
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
