import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAuth, readCookie } from '../src/server/auth'
import { createFolderRoots } from '../src/server/folders'

const temps: string[] = []
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'kageshelf-server-'))
  temps.push(dir)
  return dir
}
afterEach(async () => {
  await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('createFolderRoots', () => {
  it('accepts paths inside the mounted folders, including ones that do not exist yet', async () => {
    const root = await tempDir()
    await mkdir(path.join(root, 'downloads'))
    const folders = await createFolderRoots([root])
    await expect(folders.assertAllowed(path.join(root, 'downloads'))).resolves.toBeUndefined()
    await expect(folders.assertAllowed(path.join(root, 'anime', 'Fool Night [Jellyfin]'))).resolves.toBeUndefined()
  })

  it('rejects paths outside the mounted folders, also through .. and symlinks', async () => {
    const root = await tempDir()
    const outside = await tempDir()
    await symlink(outside, path.join(root, 'escape'))
    const folders = await createFolderRoots([root])
    await expect(folders.assertAllowed(outside)).rejects.toThrow('fora das pastas liberadas')
    await expect(folders.assertAllowed(path.join(root, '..', path.basename(outside)))).rejects.toThrow('fora das pastas liberadas')
    await expect(folders.assertAllowed(path.join(root, 'escape', 'nova'))).rejects.toThrow('fora das pastas liberadas')
  })

  it('lists only visible subfolders and stops at the mounted folder', async () => {
    const root = await tempDir()
    await mkdir(path.join(root, 'b'))
    await mkdir(path.join(root, 'a'))
    await mkdir(path.join(root, '.hidden'))
    const folders = await createFolderRoots([root])

    const top = await folders.browse()
    expect(top.path).toBeNull()
    expect(top.entries.map((entry) => entry.path)).toEqual(folders.roots)

    const listing = await folders.browse(root)
    expect(listing.entries.map((entry) => entry.name)).toEqual(['a', 'b'])
    expect(listing.parent).toBeNull()
    expect((await folders.browse(path.join(root, 'a'))).parent).toBe(root)
  })

  it('requires absolute paths and at least one folder', async () => {
    await expect(createFolderRoots(['media'])).rejects.toThrow('caminhos absolutos')
    await expect(createFolderRoots([' '])).rejects.toThrow('pelo menos uma pasta')
  })
})

describe('createAuth', () => {
  it('issues a session only for the right password', () => {
    const auth = createAuth('segredo')
    expect(auth.login('errada', '1.1.1.1')).toBeNull()
    const token = auth.login('segredo', '1.1.1.1')?.token
    expect(token).toBeTruthy()
    expect(auth.isValid(token!)).toBe(true)
    auth.logout(token!)
    expect(auth.isValid(token!)).toBe(false)
  })

  it('blocks an address after repeated wrong passwords', () => {
    const auth = createAuth('segredo')
    for (let attempt = 0; attempt < 10; attempt += 1) auth.login('errada', '2.2.2.2')
    expect(auth.isBlocked('2.2.2.2')).toBe(true)
    expect(auth.login('segredo', '2.2.2.2')).toBeNull()
    expect(auth.login('segredo', '3.3.3.3')).toBeTruthy()
  })

  it('keeps remembered logins across restarts, until logout or a password change', async () => {
    const file = path.join(await tempDir(), 'sessions.json')
    const first = createAuth('segredo', file)
    const remembered = first.login('segredo', '1.1.1.1', true)!
    const temporary = first.login('segredo', '1.1.1.1', false)!
    expect(remembered.maxAgeSeconds).toBeGreaterThan(300 * 24 * 60 * 60)
    expect(temporary.maxAgeSeconds).toBeNull()
    expect(await readFile(file, 'utf8')).not.toContain(remembered.token)

    expect(createAuth('outra', file).isValid(remembered.token)).toBe(false)
    const restarted = createAuth('segredo', file)
    expect(restarted.isValid(remembered.token)).toBe(true)
    expect(restarted.isValid(temporary.token)).toBe(false)

    restarted.logout(remembered.token)
    expect(createAuth('segredo', file).isValid(remembered.token)).toBe(false)
  })

  it('ignores a damaged sessions file', async () => {
    const file = path.join(await tempDir(), 'sessions.json')
    await writeFile(file, '{quebrado')
    const auth = createAuth('segredo', file)
    expect(auth.isValid('x')).toBe(false)
    expect(auth.isValid(auth.login('segredo', '1.1.1.1', true)!.token)).toBe(true)
  })

  it('reads the session cookie', () => {
    expect(readCookie('a=1; kageshelf_session=abc%3D; b=2', 'kageshelf_session')).toBe('abc=')
    expect(readCookie(undefined, 'kageshelf_session')).toBeUndefined()
  })
})

describe('library folder on the server', () => {
  it('puts each series in its own folder inside the Jellyfin library', async () => {
    const { createKageShelfService } = await import('../src/main/kageShelfService')
    const root = await tempDir()
    const library = path.join(root, 'Media', 'TV Shows')
    const source = path.join(root, 'Downloads', 'Fool.Night.S01.1080p.NF.WEB-DL-VARYG')
    await mkdir(library, { recursive: true })
    await mkdir(source, { recursive: true })
    const service = createKageShelfService({ userDataPath: path.join(root, 'config'), onProgress: () => undefined, libraryPath: library })

    expect(service.defaultDestination(source)).toBe(path.join(library, 'Fool Night'))
    expect(service.destinationForAnime(source, 'Fool Night', 2026)).toBe(path.join(library, 'Fool Night (2026)'))
  })

  it('creates the title folder when a library itself is chosen, and sends AniList movies to the movie library', async () => {
    const { createKageShelfService } = await import('../src/main/kageShelfService')
    const root = await tempDir()
    const shows = path.join(root, 'Media', 'TV Shows')
    const movies = path.join(root, 'Media', 'Filmes')
    const source = path.join(root, 'Downloads', 'BLOOD-C The Last Dark (2012)')
    await mkdir(shows, { recursive: true })
    await mkdir(movies, { recursive: true })
    await mkdir(source, { recursive: true })
    await writeFile(path.join(source, 'BLOOD-C The Last Dark (2012) [1080p].mkv'), 'movie')
    const service = createKageShelfService({ userDataPath: path.join(root, 'config'), onProgress: () => undefined, libraryPath: shows, movieLibraryPath: movies })

    expect((await service.scan(source, movies)).destinationPath).toBe(path.join(movies, 'BLOOD-C The Last Dark (2012)'))
    expect((await service.scan(source, shows)).destinationPath).toBe(path.join(shows, 'BLOOD-C The Last Dark (2012)'))
    expect(service.destinationForAnime(source, 'Blood-C: The Last Dark', 2012, 'movie')).toBe(path.join(movies, 'Blood-C The Last Dark (2012)'))
    expect(service.destinationForAnime(source, 'Blood-C', 2011, 'series')).toBe(path.join(shows, 'Blood-C (2011)'))
  })
})
