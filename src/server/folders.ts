import { readdir, realpath } from 'node:fs/promises'
import path from 'node:path'

/** Folders the server may read and write: the volumes mounted into the container. */
export interface FolderRoots {
  roots: string[]
  assertAllowed: (absolutePath: string) => Promise<void>
  browse: (requested?: unknown) => Promise<FolderListing>
}

export interface FolderListing {
  path: string | null
  parent: string | null
  roots: string[]
  entries: { name: string; path: string }[]
}

function isInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/**
 * Resolves symlinks on the part of the path that exists, so a link inside a
 * mounted folder cannot point the app at the rest of the server.
 */
async function physicalPath(absolutePath: string): Promise<string> {
  let current = absolutePath
  const missing: string[] = []
  for (;;) {
    try {
      return path.join(await realpath(current), ...missing.reverse())
    } catch (cause) {
      const code = (cause as NodeJS.ErrnoException).code
      if (code !== 'ENOENT' && code !== 'ENOTDIR') throw cause
      const parent = path.dirname(current)
      if (parent === current) return absolutePath
      missing.push(path.basename(current))
      current = parent
    }
  }
}

export async function createFolderRoots(configured: string[]): Promise<FolderRoots> {
  const roots: string[] = []
  for (const entry of configured) {
    const trimmed = entry.trim()
    if (!trimmed) continue
    if (!path.isAbsolute(trimmed)) throw new Error(`KAGESHELF_ROOTS precisa de caminhos absolutos: ${trimmed}`)
    roots.push(await physicalPath(path.resolve(trimmed)))
  }
  if (roots.length === 0) throw new Error('Defina pelo menos uma pasta em KAGESHELF_ROOTS.')

  async function assertAllowed(absolutePath: string): Promise<void> {
    const physical = await physicalPath(path.resolve(absolutePath))
    if (!roots.some((root) => isInside(physical, root))) {
      throw new Error(`O caminho está fora das pastas liberadas no servidor (${roots.join(', ')}): ${absolutePath}`)
    }
  }

  async function browse(requested?: unknown): Promise<FolderListing> {
    if (requested === undefined || requested === null || requested === '') {
      return { path: null, parent: null, roots, entries: roots.map((root) => ({ name: root, path: root })) }
    }
    if (typeof requested !== 'string') throw new Error('Caminho de pasta inválido.')
    const target = path.resolve(requested)
    await assertAllowed(target)
    const physical = await physicalPath(target)
    const items = await readdir(physical, { withFileTypes: true })
    const entries = items
      .filter((item) => item.isDirectory() && !item.name.startsWith('.'))
      .map((item) => ({ name: item.name, path: path.join(target, item.name) }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
    const atRoot = roots.some((root) => root === physical)
    return { path: target, parent: atRoot ? null : path.dirname(target), roots, entries }
  }

  return { roots, assertAllowed, browse }
}
