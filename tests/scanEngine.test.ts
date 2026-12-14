import { mkdtemp, mkdir, writeFile, rm, readdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { looksLikeBonusContent, mapWithConcurrency, parseEpisodeName, scanLibrary } from '../src/main/scanEngine'

const tempRoots: string[] = []

async function makeTempRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'jas-001-'))
  tempRoots.push(root)
  return root
}

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('parseEpisodeName', () => {
  it('detecta episódio num padrão de fansub com separadores e informações técnicas', () => {
    const parsed = parseEpisodeName('[#AnimeNSK]_Ichigo_Mashimaro_-_01_[Blu-Ray_1920x1080]_[HEVC_10Bit]_(4376A400)')
    expect(parsed.status).toBe('identified')
    expect(parsed.episode).toBe(1)
    expect(parsed.confidence).toBe('média')
  })

  it('detecta o episódio com marcador Final sem confundir 1920x1080, 10Bit ou hash', () => {
    const parsed = parseEpisodeName('[#AnimeNSK]_Ichigo_Mashimaro_-_12_Final_[Blu-Ray_1920x1080]_[HEVC_10Bit]_(29CD2F0E)')
    expect(parsed.status).toBe('identified')
    expect(parsed.episode).toBe(12)
    expect(parsed.confidence).toBe('média')
  })

  it('prioriza a marcação explícita SxxExx', () => {
    const parsed = parseEpisodeName('Some Anime S02E04 [1080p] [x265]')
    expect(parsed.status).toBe('identified')
    expect(parsed.season).toBe(2)
    expect(parsed.episode).toBe(4)
    expect(parsed.confidence).toBe('alta')
  })

  it('não tenta usar resolução ou codec como número de episódio', () => {
    const parsed = parseEpisodeName('Anime Movie [Blu-Ray_1920x1080]_[HEVC_10Bit]_(29CD2F0E)')
    expect(parsed.status).toBe('review')
    expect(parsed.episode).toBeNull()
  })

  it('marca como ambíguos dois possíveis episódios no mesmo nível de confiança', () => {
    const parsed = parseEpisodeName('Anime 01 [release] 02 [release]')
    expect(parsed.status).toBe('ambiguous')
  })

  it.each([
    ['[SubsPlease] Sousou no Frieren - 05 (1080p) [ABCD1234]', 5, null],
    ['Frieren - 12 (1080p)', 12, null],
    ['[Erai-raws] Frieren - 13v2 [1080p][Multiple Subtitle]', 13, null],
    ['Frieren - 16 - The Hero\'s Party', 16, null],
    ['Frieren_Ep17_[720p]', 17, null],
    ['Frieren.E14.1080p.WEB', 14, null],
    ['Frieren #08', 8, null],
    ['[Group] Frieren [09] [BD 1080p]', 9, null],
    ['Mob Psycho 100 - 05 (1080p)', 5, null],
    ['Kaiju No. 8 - 03 [1080p]', 3, null],
    ['[SubsPlease] Spy x Family S2 - 05 (1080p) [HASH1234]', 5, 2],
    ['Shingeki no Kyojin 2nd Season - 07 [720p]', 7, 2],
    ['Show Season 3 - 04 [x265]', 4, 3]
  ])('reconhece o formato comum "%s"', (name, episode, season) => {
    const parsed = parseEpisodeName(name)
    expect(parsed.status).toBe('identified')
    expect(parsed.episode).toBe(episode)
    expect(parsed.season).toBe(season)
  })

  it.each([
    ['Frieren 1x15', 1, 15],
    ['Show_S01E03_1080p', 1, 3],
    ['Show S02.E07 [WEB]', 2, 7],
    ['Show S01E05v2 [1080p]', 1, 5]
  ])('reconhece temporada e episódio explícitos em "%s"', (name, season, episode) => {
    const parsed = parseEpisodeName(name)
    expect(parsed).toMatchObject({ status: 'identified', season, episode, confidence: 'alta', explicitMarker: true })
  })

  it('não confunde 1920x1080 nem codecs com o padrão NxNN', () => {
    expect(parseEpisodeName('Anime 1920x1080 x265').status).toBe('review')
  })

  it('não lê o número da temporada como episódio', () => {
    const parsed = parseEpisodeName('Anime Season 2 [BD Batch]')
    expect(parsed.status).toBe('review')
    expect(parsed.episode).toBeNull()
    expect(parsed.season).toBe(2)
  })

  it('marca temporadas conflitantes no nome como ambíguas', () => {
    expect(parseEpisodeName('Anime S2 Season 3 - 01').status).toBe('ambiguous')
  })

  it('ignora números de resolução isolados entre colchetes', () => {
    expect(parseEpisodeName('Anime Movie [720]').status).toBe('review')
  })
})

describe('looksLikeBonusContent', () => {
  it.each(['Frieren NCOP1 [1080p]', 'Frieren - NCED [BD]', 'Frieren Creditless Opening', 'Frieren PV2', 'Frieren - Trailer'])('detecta extra em "%s"', (name) => {
    expect(looksLikeBonusContent(name)).toBe(true)
  })

  it.each(['One Piece - 1071 [1080p]', 'Frieren - 05 (1080p)', '[OP-Subs] Frieren - 01'])('não marca episódio comum "%s" como extra', (name) => {
    expect(looksLikeBonusContent(name)).toBe(false)
  })
})

describe('scanLibrary', () => {
  it('faz uma prévia sem alterar a origem e conta vídeo/legenda', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Ichigo Mashimaro (2005)')
    await mkdir(path.join(source, 'Season 01'), { recursive: true })
    await writeFile(path.join(source, 'Season 01', '[#AnimeNSK]_Ichigo_Mashimaro_-_01_[Blu-Ray_1920x1080]_[HEVC_10Bit]_(4376A400).mkv'), 'test-video-01')
    await writeFile(path.join(source, 'Season 01', '[#AnimeNSK]_Ichigo_Mashimaro_-_12_Final_[Blu-Ray_1920x1080]_[HEVC_10Bit]_(29CD2F0E).mkv'), 'test-video-12')
    await writeFile(path.join(source, 'Season 01', 'Ichigo Mashimaro - 01.ass'), 'subtitle')

    const result = await scanLibrary(source)
    const originalFilesAfter = await readdir(path.join(source, 'Season 01'))

    expect(result.videoCount).toBe(2)
    expect(result.subtitleCount).toBe(1)
    expect(result.rows.map((row) => row.episode).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([1, 12])
    expect(result.rows.every((row) => row.status === 'identified')).toBe(true)
    expect(result.destinationPath).toBe(path.join(temp, 'Ichigo Mashimaro (2005) [Jellyfin]'))
    expect(originalFilesAfter).toHaveLength(3)
    expect(result.mode).toBe('read-only-preview')
  })

  it('limpa nomes de release na pasta de origem para o padrão do Jellyfin', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Fool.Night.S01.1080p.NF.WEB-DL.DUAL.DDP5.1.H.264-VARYG')
    await mkdir(source, { recursive: true })
    await writeFile(path.join(source, 'Fool.Night.S01E01.Red.Spider.Lily.1080p.NF.WEB-DL.DUAL.DDP5.1.H.264-VARYG.mkv'), 'ep-01')
    await writeFile(path.join(source, 'Fool.Night.S01E02.Sapphire.Berry.1080p.NF.WEB-DL.DUAL.DDP5.1.H.264-VARYG.mkv'), 'ep-02')

    const result = await scanLibrary(source)

    expect(result.seriesName).toBe('Fool Night')
    expect(result.destinationPath).toBe(path.join(temp, 'Fool Night [Jellyfin]'))
    expect(result.rows.map((row) => row.outputRelativePath).sort()).toEqual([
      'Season 01/Fool Night S01E01.mkv',
      'Season 01/Fool Night S01E02.mkv'
    ])
  })



  it('detects numbered OVAs from folder structure and proposes Season 00', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Example Anime (2024)')
    await mkdir(path.join(source, 'OVA'), { recursive: true })
    await writeFile(path.join(source, 'OVA', 'Example Anime - 01 [1080p].mkv'), 'ova-one')

    const result = await scanLibrary(source)
    const row = result.rows[0]
    expect(row.contentKind).toBe('special')
    expect(row.season).toBe(0)
    expect(row.episode).toBe(1)
    expect(row.specialLabel).toBe('OVA 01')
    expect(row.outputRelativePath).toBe('Season 00/Example Anime S00E01 - OVA 01.mkv')
  })

  it('does not mistake a series title containing Special for a conflicting special marker when its folder says OVA', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Specials A')
    await mkdir(path.join(source, 'OVA'), { recursive: true })
    await writeFile(path.join(source, 'OVA', 'Specials A - 01 [1080p].mkv'), 'ova-one')

    const result = await scanLibrary(source)
    const row = result.rows[0]
    expect(row.contentKind).toBe('special')
    expect(row.status).toBe('identified')
    expect(row.specialLabel).toBe('OVA 01')
    expect(row.outputRelativePath).toContain('Season 00/Specials A S00E01 - OVA 01.mkv')
  })

  it('detects specials numbered after or before the special marker', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Example Anime')
    await mkdir(source, { recursive: true })
    await writeFile(path.join(source, 'Example Anime OVA 02 [1080p].mkv'), 'ova-two')
    await writeFile(path.join(source, 'Example Anime - 03 Special [1080p].mkv'), 'special-three')

    const result = await scanLibrary(source)
    expect(result.rows.every((row) => row.contentKind === 'special' && row.status === 'identified')).toBe(true)
    expect(result.rows.map((row) => row.episode).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([2, 3])
  })

  it('uses the filename marker inside a generic Specials folder instead of reporting a conflict', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Example Anime')
    await mkdir(path.join(source, 'Specials'), { recursive: true })
    await writeFile(path.join(source, 'Specials', 'Example Anime OVA 01.mkv'), 'ova-one')
    await writeFile(path.join(source, 'Specials', 'Example Anime - 02 [1080p].mkv'), 'special-two')

    const result = await scanLibrary(source)
    const byName = new Map(result.rows.map((row) => [row.originalName, row]))
    expect(byName.get('Example Anime OVA 01.mkv')).toMatchObject({ contentKind: 'special', status: 'identified', specialLabel: 'OVA 01' })
    expect(byName.get('Example Anime - 02 [1080p].mkv')).toMatchObject({ contentKind: 'special', status: 'identified', specialLabel: 'Special 02' })
  })

  it('does not treat a release group tag as a special marker', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Example Anime')
    await mkdir(source, { recursive: true })
    await writeFile(path.join(source, '[SP-Subs] Example Anime - 04 [1080p].mkv'), 'video')

    const result = await scanLibrary(source)
    expect(result.rows[0]).toMatchObject({ contentKind: 'episode', status: 'identified', season: 1, episode: 4 })
  })

  it('flags creditless openings and endings for review instead of guessing an episode', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Example Anime')
    await mkdir(source, { recursive: true })
    await writeFile(path.join(source, 'Example Anime - NCOP1 [1080p].mkv'), 'ncop')
    await writeFile(path.join(source, 'Example Anime - 01 [1080p].mkv'), 'episode')

    const result = await scanLibrary(source)
    const ncop = result.rows.find((row) => row.originalName.includes('NCOP'))!
    expect(ncop.status).toBe('review')
    expect(ncop.episode).toBeNull()
    expect(ncop.method).toContain('Conteúdo extra')
    expect(result.warnings.some((warning) => warning.includes('extras'))).toBe(true)
  })

  it('reads the season from SubsPlease style names and checks it against the folder', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Spy x Family')
    await mkdir(path.join(source, 'Season 02'), { recursive: true })
    await writeFile(path.join(source, 'Season 02', '[SubsPlease] Spy x Family S2 - 05 (1080p) [ABCD1234].mkv'), 'video')

    const result = await scanLibrary(source)
    expect(result.rows[0]).toMatchObject({ status: 'identified', season: 2, episode: 5, outputRelativePath: 'Season 02/Spy x Family S02E05.mkv' })
  })

  it('keeps a possible movie for manual confirmation instead of guessing an episode', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Example Anime')
    await mkdir(source, { recursive: true })
    await writeFile(path.join(source, 'Example Anime The Movie (2024).mkv'), 'movie')

    const result = await scanLibrary(source)
    expect(result.rows[0].contentKind).toBe('movie')
    expect(result.rows[0].status).toBe('review')
    expect(result.rows[0].outputRelativePath).toBeNull()
  })

  it('marks a path with conflicting season folders as ambiguous', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Example Anime')
    await mkdir(path.join(source, 'Season 01', 'Season 02'), { recursive: true })
    await writeFile(path.join(source, 'Season 01', 'Season 02', 'Example Anime S02E01.mkv'), 'video')

    const result = await scanLibrary(source)
    expect(result.rows[0].status).toBe('ambiguous')
    expect(result.rows[0].note).toContain('temporada')
  })

  it('bloqueia um destino dentro da origem', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Anime')
    await mkdir(source, { recursive: true })
    await writeFile(path.join(source, 'Anime - 01 [1080p].mkv'), 'video')

    await expect(scanLibrary(source, path.join(source, 'Anime [Jellyfin]'))).rejects.toThrow('não pode ficar dentro')
  })

  it('bloqueia usar uma pasta [Jellyfin] como origem', async () => {
    const temp = await makeTempRoot()
    const source = path.join(temp, 'Anime [Jellyfin]')
    await mkdir(source, { recursive: true })
    await writeFile(path.join(source, 'Anime S01E01.mkv'), 'video')

    await expect(scanLibrary(source)).rejects.toThrow('origem parece estar dentro de uma pasta [Jellyfin]')
  })
})

describe('mapWithConcurrency', () => {
  it('preserves order and never exceeds the concurrency limit', async () => {
    let active = 0
    let peak = 0
    const values = Array.from({ length: 25 }, (_, index) => index)
    const result = await mapWithConcurrency(values, 4, async (value) => {
      active += 1
      peak = Math.max(peak, active)
      await new Promise((resolve) => setTimeout(resolve, (value % 3) * 2))
      active -= 1
      return value * 2
    })
    expect(result).toEqual(values.map((value) => value * 2))
    expect(peak).toBeLessThanOrEqual(4)
  })
})
