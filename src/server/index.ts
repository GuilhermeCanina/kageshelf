import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { chown, lchown, mkdir, readdir, readFile, stat } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createKageShelfService } from '../main/kageShelfService'
import type { ExecutionProgress } from '../shared/types'
import { createAuth, readCookie, SESSION_COOKIE } from './auth'
import { createFolderRoots } from './folders'
import { loginPage } from './loginPage'

const MAX_BODY_BYTES = 32 * 1024 * 1024
const STATIC_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
}
const CONTENT_SECURITY_POLICY = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.anilist.co; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

function securityHeaders(response: ServerResponse): void {
  response.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY)
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader('Referrer-Policy', 'same-origin')
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body ?? null)
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(payload)
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Requisição grande demais.')
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function clientAddress(request: IncomingMessage): string {
  return request.socket.remoteAddress ?? 'unknown'
}

/** Rejects requests sent by another site; the API also requires a custom header. */
function assertSameOrigin(request: IncomingMessage): void {
  const fetchSite = request.headers['sec-fetch-site']
  if (fetchSite === 'same-origin' || fetchSite === 'none') return
  if (fetchSite === 'cross-site' || fetchSite === 'same-site') throw new HttpError(403, 'Origem não autorizada.')
  const origin = request.headers.origin
  if (!origin) return
  const host = request.headers.host
  try {
    if (new URL(origin).host !== host) throw new HttpError(403, 'Origem não autorizada.')
  } catch (cause) {
    if (cause instanceof HttpError) throw cause
    throw new HttpError(403, 'Origem não autorizada.')
  }
}

export interface ServerConfig {
  port: number
  host: string
  password: string
  roots: string[]
  libraryPath: string
  movieLibraryPath: string
  dataDir: string
  webDir: string
}

export async function startServer(config: ServerConfig) {
  await mkdir(config.dataDir, { recursive: true })
  const folders = await createFolderRoots(config.roots)
  if (config.libraryPath) await folders.assertAllowed(config.libraryPath)
  if (config.movieLibraryPath) await folders.assertAllowed(config.movieLibraryPath)
  const auth = createAuth(config.password, path.join(config.dataDir, 'login-sessions.json'))
  const listeners = new Set<ServerResponse>()
  let lastProgress: ExecutionProgress | null = null

  const service = createKageShelfService({
    userDataPath: config.dataDir,
    assertAllowedPath: folders.assertAllowed,
    libraryPath: config.libraryPath,
    movieLibraryPath: config.movieLibraryPath,
    keepFolders: folders.roots,
    onProgress: (progress) => {
      lastProgress = progress
      const frame = `data: ${JSON.stringify(progress)}\n\n`
      for (const listener of listeners) listener.write(frame)
    }
  })
  await service.init()

  // Same names and arguments as window.kageShelf in the desktop app.
  const commands: Record<string, (...args: unknown[]) => unknown> = {
    defaultDestination: (sourcePath) => service.defaultDestination(sourcePath),
    defaultDestinationForAnime: (sourcePath, title, year, kind) => service.destinationForAnime(sourcePath, title, year, kind),
    scan: (sourcePath, destinationPath) => service.scan(sourcePath, destinationPath),
    buildOrganizationPlan: (result, aniListId) => service.buildPlan(result, aniListId),
    validateOrganizationPlan: (plan) => service.validatePlan(plan),
    approveOrganizationPlan: (planId, signature) => service.approvePlan(planId, signature),
    executeOrganizationPlan: (planId, mode) => service.execute(planId, mode).finally(() => { lastProgress = null }),
    cancelOrganizationExecution: (planId) => service.cancel(planId),
    rollbackOrganizationExecution: (runId) => service.rollback(runId),
    listOrganizationExecutionHistory: () => service.history(),
    resumeOrganizationExecution: (runId) => service.resume(runId).finally(() => { lastProgress = null }),
    searchAniList: (query) => service.searchAniList(query),
    getAniListAssociation: (sourcePath) => service.getAssociation(sourcePath),
    saveAniListAssociation: (sourcePath, anime) => service.saveAssociation(sourcePath, anime),
    removeAniListAssociation: (sourcePath) => service.deleteAssociation(sourcePath),
    getEpisodeCorrections: (sourcePath) => service.getCorrections(sourcePath),
    saveEpisodeCorrection: (sourcePath, correction) => service.saveCorrection(sourcePath, correction),
    removeEpisodeCorrection: (sourcePath, relativePath) => service.deleteCorrection(sourcePath, relativePath),
    browseFolders: (folderPath) => folders.browse(folderPath)
  }

  async function serveStatic(response: ServerResponse, pathname: string): Promise<void> {
    const relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '')
    const target = path.resolve(config.webDir, relative)
    if (!target.startsWith(config.webDir + path.sep)) throw new HttpError(404, 'Não encontrado.')
    const info = await stat(target).catch(() => null)
    if (!info?.isFile()) throw new HttpError(404, 'Não encontrado.')
    const type = STATIC_TYPES[path.extname(target).toLowerCase()] ?? 'application/octet-stream'
    const cache = relative.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache })
    response.end(await readFile(target))
  }

  async function route(request: IncomingMessage, response: ServerResponse): Promise<void> {
    securityHeaders(response)
    const url = new URL(request.url ?? '/', 'http://localhost')
    const method = request.method ?? 'GET'
    const token = readCookie(request.headers.cookie, SESSION_COOKIE)
    const authenticated = auth.isValid(token)

    if (url.pathname === '/health') return sendJson(response, 200, { ok: true })

    if (url.pathname === '/login') {
      if (method === 'GET') {
        if (authenticated) {
          response.writeHead(303, { Location: '/' })
          return void response.end()
        }
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
        return void response.end(loginPage(url.searchParams.get('erro')))
      }
      if (method === 'POST') {
        assertSameOrigin(request)
        const address = clientAddress(request)
        const form = new URLSearchParams(await readBody(request))
        const session = auth.login(form.get('password'), address, form.get('remember') === '1')
        if (!session) {
          response.writeHead(303, { Location: auth.isBlocked(address) ? '/login?erro=bloqueado' : '/login?erro=senha' })
          return void response.end()
        }
        response.writeHead(303, {
          Location: '/',
          // Lax, not Strict: Strict would ask for the password again when the app is opened from
          // a dashboard on another address. Commands still need a POST with the app's own header.
          'Set-Cookie': `${SESSION_COOKIE}=${session.token}; HttpOnly; SameSite=Lax; Path=/${session.maxAgeSeconds === null ? '' : `; Max-Age=${session.maxAgeSeconds}`}`
        })
        return void response.end()
      }
    }

    if (url.pathname === '/logout' && method === 'POST') {
      assertSameOrigin(request)
      auth.logout(token)
      response.writeHead(303, { Location: '/login', 'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0` })
      return void response.end()
    }

    if (!authenticated) {
      if (url.pathname.startsWith('/api/')) throw new HttpError(401, 'Faça login novamente.')
      response.writeHead(303, { Location: '/login' })
      return void response.end()
    }

    if (url.pathname === '/api/events' && method === 'GET') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' })
      response.write(': conectado\n\n')
      if (lastProgress) response.write(`data: ${JSON.stringify(lastProgress)}\n\n`)
      listeners.add(response)
      const keepAlive = setInterval(() => response.write(': ping\n\n'), 25_000)
      request.on('close', () => {
        clearInterval(keepAlive)
        listeners.delete(response)
      })
      return
    }

    const commandMatch = url.pathname.match(/^\/api\/call\/([A-Za-z]+)$/)
    if (commandMatch && method === 'POST') {
      assertSameOrigin(request)
      if (request.headers['x-kageshelf'] !== '1') throw new HttpError(403, 'Requisição sem o cabeçalho do KageShelf.')
      const command = commands[commandMatch[1]]
      if (!command) throw new HttpError(404, 'Comando desconhecido.')
      const body = JSON.parse((await readBody(request)) || '{}') as { args?: unknown }
      const args = Array.isArray(body.args) ? body.args : []
      try {
        return sendJson(response, 200, { result: await command(...args) })
      } catch (cause) {
        return sendJson(response, 400, { error: cause instanceof Error ? cause.message : String(cause) })
      }
    }

    if (method === 'GET' && !url.pathname.startsWith('/api/')) return serveStatic(response, url.pathname)
    throw new HttpError(404, 'Não encontrado.')
  }

  const server = createServer((request, response) => {
    route(request, response).catch((cause: unknown) => {
      const status = cause instanceof HttpError ? cause.status : cause instanceof SyntaxError ? 400 : 500
      const message = cause instanceof Error ? cause.message : 'Erro interno.'
      if (status === 500) console.error(cause)
      if (!response.headersSent) sendJson(response, status, { error: status === 500 ? 'Erro interno do servidor.' : message })
      else response.end()
    })
  })
  // Copying a season can take a while; the request stays open until it finishes.
  server.requestTimeout = 0
  await new Promise<void>((resolve) => server.listen(config.port, config.host, resolve))
  return { server, roots: folders.roots }
}

function readConfig(): ServerConfig {
  const here = path.dirname(fileURLToPath(import.meta.url))
  let password = process.env.KAGESHELF_PASSWORD ?? ''
  if (!password) {
    password = randomBytes(9).toString('base64url')
    console.warn(`KAGESHELF_PASSWORD não foi definida. Senha temporária desta execução: ${password}`)
  }
  return {
    port: Number(process.env.PORT ?? 8790),
    host: process.env.HOST ?? '0.0.0.0',
    password,
    roots: (process.env.KAGESHELF_ROOTS ?? '/media').split(','),
    libraryPath: process.env.KAGESHELF_LIBRARY ?? '',
    movieLibraryPath: process.env.KAGESHELF_MOVIE_LIBRARY ?? '',
    dataDir: path.resolve(process.env.KAGESHELF_DATA ?? '/config'),
    webDir: path.resolve(process.env.KAGESHELF_WEB ?? path.join(here, 'web'))
  }
}

/**
 * Started as root (the container default), the server takes over the config
 * folder and then runs as PUID:PGID, ideally the same user as Jellyfin, so the
 * organized files do not belong to root.
 */
async function dropPrivileges(dataDir: string): Promise<void> {
  if (typeof process.getuid !== 'function' || process.getuid() !== 0) return
  const uid = Number(process.env.PUID ?? 1000)
  const gid = Number(process.env.PGID ?? 1000)
  if (!Number.isInteger(uid) || !Number.isInteger(gid) || uid < 0 || gid < 0) throw new Error('PUID e PGID precisam ser números.')
  if (uid === 0) return
  await mkdir(dataDir, { recursive: true })
  await chownTree(dataDir, uid, gid)
  process.setgroups?.([gid])
  process.setgid?.(gid)
  process.setuid?.(uid)
}

async function chownTree(target: string, uid: number, gid: number): Promise<void> {
  await chown(target, uid, gid)
  for (const entry of await readdir(target, { withFileTypes: true })) {
    const child = path.join(target, entry.name)
    if (entry.isDirectory()) await chownTree(child, uid, gid)
    else await lchown(child, uid, gid)
  }
}

const isEntryPoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntryPoint) {
  const config = readConfig()
  dropPrivileges(config.dataDir).then(() => startServer(config)).then(({ roots }) => {
    console.log(`KageShelf ouvindo em http://${config.host}:${config.port} · pastas liberadas: ${roots.join(', ')}${config.libraryPath ? ` · séries: ${config.libraryPath}` : ''}${config.movieLibraryPath ? ` · filmes: ${config.movieLibraryPath}` : ''}`)
  }).catch((cause: unknown) => {
    console.error(cause instanceof Error ? cause.message : cause)
    process.exit(1)
  })
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(0))
}
