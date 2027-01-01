import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'

const DAY_MS = 24 * 60 * 60 * 1000
const REMEMBERED_TTL_MS = 365 * DAY_MS
const SESSION_TTL_MS = DAY_MS
const MAX_REMEMBERED = 50
const MAX_FAILURES = 10
const FAILURE_WINDOW_MS = 15 * 60 * 1000
export const SESSION_COOKIE = 'kageshelf_session'

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

interface Session {
  expiresAt: number
  remembered: boolean
}

export interface LoginSession {
  token: string
  /** Cookie lifetime, or null for a cookie that ends with the browser. */
  maxAgeSeconds: number | null
}

/**
 * Password login with a per-address attempt limit. Remembered sessions are kept in
 * sessionsFile, so they survive container restarts and updates.
 */
export function createAuth(password: string, sessionsFile?: string) {
  const expected = digest(password)
  const sessions = new Map<string, Session>()
  const failures = new Map<string, { count: number; since: number }>()

  // Only this keyed hash is stored: the file cannot be used to log in, and changing
  // the password invalidates every remembered session.
  const sessionId = (token: string) => createHmac('sha256', expected).update(token, 'utf8').digest('base64url')

  function load(): void {
    if (!sessionsFile) return
    try {
      const stored: unknown = JSON.parse(readFileSync(sessionsFile, 'utf8'))
      if (!Array.isArray(stored)) return
      for (const entry of stored) {
        if (typeof entry?.id === 'string' && typeof entry.expiresAt === 'number' && entry.expiresAt > Date.now()) {
          sessions.set(entry.id, { expiresAt: entry.expiresAt, remembered: true })
        }
      }
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('Não foi possível ler os logins lembrados:', cause)
    }
  }

  function save(): void {
    if (!sessionsFile) return
    const now = Date.now()
    const entries = [...sessions]
      .filter(([, session]) => session.remembered && session.expiresAt > now)
      .slice(-MAX_REMEMBERED)
      .map(([id, { expiresAt }]) => ({ id, expiresAt }))
    try {
      const temporary = `${sessionsFile}.tmp`
      writeFileSync(temporary, JSON.stringify(entries), { mode: 0o600 })
      renameSync(temporary, sessionsFile)
    } catch (cause) {
      console.warn('Não foi possível salvar os logins lembrados:', cause)
    }
  }

  load()

  function blocked(address: string, now = Date.now()): boolean {
    const entry = failures.get(address)
    if (!entry) return false
    if (now - entry.since > FAILURE_WINDOW_MS) {
      failures.delete(address)
      return false
    }
    return entry.count >= MAX_FAILURES
  }

  return {
    /** Returns a new session, or null when the password is wrong or the address is blocked. */
    login(candidate: unknown, address: string, remember = false): LoginSession | null {
      const now = Date.now()
      if (blocked(address, now)) return null
      if (typeof candidate !== 'string' || !timingSafeEqual(digest(candidate), expected)) {
        const entry = failures.get(address) ?? { count: 0, since: now }
        entry.count += 1
        failures.set(address, entry)
        return null
      }
      failures.delete(address)
      const token = randomBytes(32).toString('base64url')
      const ttl = remember ? REMEMBERED_TTL_MS : SESSION_TTL_MS
      sessions.set(sessionId(token), { expiresAt: now + ttl, remembered: remember })
      if (remember) save()
      return { token, maxAgeSeconds: remember ? Math.floor(ttl / 1000) : null }
    },

    isBlocked: (address: string) => blocked(address),

    isValid(token: string | undefined): boolean {
      if (!token) return false
      const id = sessionId(token)
      const session = sessions.get(id)
      if (!session) return false
      if (session.expiresAt < Date.now()) {
        sessions.delete(id)
        return false
      }
      return true
    },

    logout(token: string | undefined): void {
      if (!token) return
      const id = sessionId(token)
      const remembered = sessions.get(id)?.remembered
      if (sessions.delete(id) && remembered) save()
    }
  }
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return decodeURIComponent(rest.join('='))
  }
  return undefined
}
