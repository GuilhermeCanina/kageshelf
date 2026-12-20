import { link, lstat, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { scanLibrary } from '../src/main/scanEngine'
import { buildOrganizationPlan, validateOrganizationPlan } from '../src/main/organizationPlan'
import { executeOrganizationPlan, listOrganizationExecutionHistory, resumeOrganizationExecution, rollbackOrganizationExecution } from '../src/main/organizationExecution'
import type { ExecutionJournal, OrganizationPlan } from '../src/shared/types'

const roots: string[] = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))

async function library(episodes: Record<string, string>) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'kageshelf-move-'))
  roots.push(root)
  const source = path.join(root, 'Downloads', 'Anime.S01.1080p.WEB-DL-GROUP')
  const destination = path.join(root, 'TV Shows', 'Anime [Jellyfin]')
  const userData = path.join(root, 'config')
  await mkdir(source, { recursive: true })
  for (const [name, content] of Object.entries(episodes)) await writeFile(path.join(source, name), content)
  return { root, source, destination, userData }
}

async function approvedPlan(source: string, destination: string): Promise<OrganizationPlan> {
  const plan = await buildOrganizationPlan(await scanLibrary(source, destination))
  return { ...plan, validation: await validateOrganizationPlan(plan), approvedAt: new Date().toISOString() }
}

const exists = (filePath: string) => lstat(filePath).then(() => true, () => false)
const sha = (value: string) => createHash('sha256').update(value).digest('hex')
const journalFile = (userData: string, runId: string) => path.join(userData, 'organization-executions', `${runId}.json`)
async function readJournalFile(userData: string, runId: string): Promise<ExecutionJournal> {
  return JSON.parse(await readFile(journalFile(userData, runId), 'utf8')) as ExecutionJournal
}

describe('move mode', () => {
  it('moves files on the same disk without copying data and removes the originals', async () => {
    const { source, destination, userData } = await library({ 'Anime.S01E01.1080p.mkv': 'one', 'Anime.S01E02.1080p.mkv': 'two' })
    const plan = await approvedPlan(source, destination)
    const inodeBefore = (await lstat(path.join(source, 'Anime.S01E01.1080p.mkv'))).ino

    const result = await executeOrganizationPlan(plan, userData, () => undefined, () => false, 'move')

    expect(result.status).toBe('completed')
    expect(result.mode).toBe('move')
    expect(result.copiedFiles).toBe(2)
    expect(await exists(source)).toBe(false)
    const first = path.join(destination, 'Season 01', 'Anime S01E01.mkv')
    expect(await readFile(first, 'utf8')).toBe('one')
    // Same inode: the data was not rewritten, so no extra space was used.
    expect((await lstat(first)).ino).toBe(inodeBefore)

    const journal = await readJournalFile(userData, result.runId)
    expect(journal.mode).toBe('move')
    expect(journal.pendingMove ?? null).toBeNull()
    expect(journal.files.every((file) => file.sourceRemovedAt && file.sha256 === sha(file.sourceRelativePath.includes('E01') ? 'one' : 'two'))).toBe(true)
    expect((await listOrganizationExecutionHistory(userData))[0].mode).toBe('move')
  })

  it('puts moved files back under their original names on rollback', async () => {
    const { source, destination, userData } = await library({ 'Anime.S01E01.1080p.mkv': 'one', 'Anime.S01E02.1080p.mkv': 'two' })
    const plan = await approvedPlan(source, destination)
    const result = await executeOrganizationPlan(plan, userData, () => undefined, () => false, 'move')

    const rollback = await rollbackOrganizationExecution(userData, result.runId)

    expect(rollback.errors).toEqual([])
    expect(rollback.removedFiles).toBe(2)
    expect(await readFile(path.join(source, 'Anime.S01E01.1080p.mkv'), 'utf8')).toBe('one')
    expect(await readFile(path.join(source, 'Anime.S01E02.1080p.mkv'), 'utf8')).toBe('two')
    expect(await exists(path.join(destination, 'Season 01', 'Anime S01E01.mkv'))).toBe(false)
    expect((await listOrganizationExecutionHistory(userData))[0].status).toBe('rolled-back')
  })

  it('preserves a moved file on rollback when its original path is now taken by another file', async () => {
    const { source, destination, userData } = await library({ 'Anime.S01E01.1080p.mkv': 'one' })
    const plan = await approvedPlan(source, destination)
    const result = await executeOrganizationPlan(plan, userData, () => undefined, () => false, 'move')
    await mkdir(source, { recursive: true })
    await writeFile(path.join(source, 'Anime.S01E01.1080p.mkv'), 'a different download')

    const rollback = await rollbackOrganizationExecution(userData, result.runId)

    expect(rollback.removedFiles).toBe(0)
    expect(rollback.skippedFiles).toBe(1)
    expect(await readFile(path.join(destination, 'Season 01', 'Anime S01E01.mkv'), 'utf8')).toBe('one')
    expect(await readFile(path.join(source, 'Anime.S01E01.1080p.mkv'), 'utf8')).toBe('a different download')
  })

  it('stops between files when cancelled and finishes the rest on resume', async () => {
    const { source, destination, userData } = await library({ 'Anime.S01E01.1080p.mkv': 'one', 'Anime.S01E02.1080p.mkv': 'two' })
    const plan = await approvedPlan(source, destination)
    let moved = 0
    const result = await executeOrganizationPlan(plan, userData, (progress) => { moved = progress.completedFiles }, () => moved >= 1, 'move')

    expect(result.status).toBe('cancelled')
    expect(result.copiedFiles).toBe(1)
    expect(await readdir(source)).toEqual(['Anime.S01E02.1080p.mkv'])

    const resumed = await resumeOrganizationExecution(userData, result.runId, () => undefined, () => false)
    expect(resumed.status).toBe('completed')
    expect(resumed.copiedFiles).toBe(2)
    expect(resumed.sourceFolderRemoved).toBe(true)
    expect(await exists(source)).toBe(false)
    expect(await readFile(path.join(destination, 'Season 01', 'Anime S01E02.mkv'), 'utf8')).toBe('two')
  })

  it('recovers a move interrupted after the hard link but before the journal record', async () => {
    const { source, destination, userData } = await library({ 'Anime.S01E01.1080p.mkv': 'one' })
    const plan = await approvedPlan(source, destination)
    // Cancel before the first file to get a saved journal, then reproduce the crash state.
    const cancelled = await executeOrganizationPlan(plan, userData, () => undefined, () => true, 'move')
    const journal = await readJournalFile(userData, cancelled.runId)
    const item = journal.items![0]
    const sourceFile = path.join(source, item.sourceRelativePath)
    const target = path.join(destination, item.destinationRelativePath)
    const info = await lstat(sourceFile)
    await mkdir(path.dirname(target), { recursive: true })
    await link(sourceFile, target)
    journal.status = 'interrupted'
    journal.pendingMove = {
      itemIndex: 0,
      sourceRelativePath: item.sourceRelativePath,
      destinationRelativePath: item.destinationRelativePath,
      sha256: sha('one'),
      sizeBytes: item.sizeBytes,
      device: info.dev,
      inode: info.ino,
      modifiedAtMs: item.modifiedAtMs,
      kind: item.kind
    }
    await writeFile(journalFile(userData, cancelled.runId), JSON.stringify(journal))

    const resumed = await resumeOrganizationExecution(userData, cancelled.runId, () => undefined, () => false)

    expect(resumed.status).toBe('completed')
    expect(await exists(sourceFile)).toBe(false)
    expect(await readFile(target, 'utf8')).toBe('one')
    const after = await readJournalFile(userData, cancelled.runId)
    expect(after.pendingMove).toBeNull()
    expect(after.files[0]).toMatchObject({ method: 'link', sha256: sha('one') })
    expect(after.files[0].sourceRemovedAt).toBeTruthy()
  })

  it('only removes a copied original that still matches the verified hash', async () => {
    const { source, destination, userData } = await library({ 'Anime.S01E01.1080p.mkv': 'one', 'Anime.S01E02.1080p.mkv': 'two' })
    const plan = await approvedPlan(source, destination)
    // A copy run stands in for the cross-disk path: published copies whose originals still exist.
    const copied = await executeOrganizationPlan(plan, userData, () => undefined, () => false, 'copy')
    const journal = await readJournalFile(userData, copied.runId)
    journal.mode = 'move'
    journal.status = 'interrupted'
    for (const file of journal.files) file.method = 'copy'
    await writeFile(journalFile(userData, copied.runId), JSON.stringify(journal))
    await writeFile(path.join(source, 'Anime.S01E02.1080p.mkv'), 'changed after the copy')

    await expect(resumeOrganizationExecution(userData, copied.runId, () => undefined, () => false)).rejects.toThrow(/não corresponde ao destino verificado/)
    expect(await exists(path.join(source, 'Anime.S01E01.1080p.mkv'))).toBe(false)
    expect(await readFile(path.join(source, 'Anime.S01E02.1080p.mkv'), 'utf8')).toBe('changed after the copy')
  })
})

describe('move mode cleanup', () => {
  it('removes the emptied source folder and reports files that stayed behind', async () => {
    const { source, destination, userData } = await library({ 'Anime.S01E01.1080p.mkv': 'one' })
    await mkdir(path.join(source, 'Sample'))
    const plan = await approvedPlan(source, destination)
    const result = await executeOrganizationPlan(plan, userData, () => undefined, () => false, 'move')
    expect(result.sourceFolderRemoved).toBe(true)
    expect(await exists(source)).toBe(false)

    // Rollback recreates the folder and puts the file back.
    await rollbackOrganizationExecution(userData, result.runId)
    expect(await readFile(path.join(source, 'Anime.S01E01.1080p.mkv'), 'utf8')).toBe('one')
  })

  it('keeps the source folder when files outside the plan are left in it', async () => {
    const { source, destination, userData } = await library({ 'Anime.S01E01.1080p.mkv': 'one', 'release.nfo': 'info' })
    const plan = await approvedPlan(source, destination)
    const result = await executeOrganizationPlan(plan, userData, () => undefined, () => false, 'move')
    expect(result.sourceFolderRemoved).toBe(false)
    expect(result.leftoverFiles).toEqual(['release.nfo'])
    expect(await readdir(source)).toEqual(['release.nfo'])
  })
})

describe('move mode keeps mounted folders', () => {
  it('empties but never removes a protected source folder such as Downloads itself', async () => {
    const { source, destination, userData } = await library({ 'Anime.S01E01.1080p.mkv': 'one' })
    const plan = await approvedPlan(source, destination)
    const result = await executeOrganizationPlan(plan, userData, () => undefined, () => false, 'move', { keepFolders: [source] })
    expect(result.status).toBe('completed')
    expect(result.sourceFolderRemoved).toBe(false)
    expect(await readdir(source)).toEqual([])
  })
})
