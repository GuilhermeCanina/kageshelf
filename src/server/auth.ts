import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
const MAX_FAILURES = 10
const FAILURE_WINDOW_MS = 15 * 60 * 1000
export const SESSION_COOKIE = 'kageshelf_session'

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

/** Password login with in-memory sessions and a per-address attempt limit. */
export function createAuth(password: string) {
  const expected = digest(password)
  const sessions = new Map<string, number>()
  const failures = new Map<string, { count: number; since: number }>()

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
    /** Returns a new session token, or null when the password is wrong or the address is blocked. */
    login(candidate: unknown, address: string): string | null {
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
      sessions.set(token, now + SESSION_TTL_MS)
      return token
    },

    isBlocked: (address: string) => blocked(address),

    isValid(token: string | undefined): boolean {
      if (!token) return false
      const expiresAt = sessions.get(token)
      if (!expiresAt) return false
      if (expiresAt < Date.now()) {
        sessions.delete(token)
        return false
      }
      return true
    },

    logout(token: string | undefined): void {
      if (token) sessions.delete(token)
    },

    maxAgeSeconds: Math.floor(SESSION_TTL_MS / 1000)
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
