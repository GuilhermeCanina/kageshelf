import { describe, expect, it } from 'vitest'
import { seriesFolderLabel, seriesNameFromFolder } from '../src/shared/seriesName'

describe('seriesNameFromFolder', () => {
  it.each([
    ['Fool.Night.S01.1080p.NF.WEB-DL.DUAL.DDP5.1.H.264-VARYG', 'Fool Night', null],
    ['[SubsPlease] Sousou no Frieren (1080p) [Batch]', 'Sousou no Frieren', null],
    ['Ichigo Mashimaro (2005)', 'Ichigo Mashimaro', 2005],
    ['Ichigo Mashimaro (2005) [Jellyfin]', 'Ichigo Mashimaro', 2005],
    ['Dandadan.2024.S01.1080p.CR.WEB-DL.AAC2.0.H.264-VARYG', 'Dandadan', 2024],
    ['Kaiju.No.8.S01E01-E12.1080p.AMZN.WEB-DL.x265-GROUP', 'Kaiju No 8', null],
    ['Kaiju_No_8_1080p', 'Kaiju No 8', null],
    ['Shingeki no Kyojin Season 3 [BD 1080p]', 'Shingeki no Kyojin', null],
    ['Mushoku Tensei 2nd Season - 1080p', 'Mushoku Tensei', null],
    ['Sono Bisque Doll wa Koi wo Suru - S01 [Dual Audio]', 'Sono Bisque Doll wa Koi wo Suru', null],
    ['Dr. Stone', 'Dr. Stone', null],
    ['Re:Zero kara Hajimeru Isekai Seikatsu', 'Re:Zero kara Hajimeru Isekai Seikatsu', null],
    ['86 Eighty-Six', '86 Eighty-Six', null],
    ['Blade Runner Black Out 2022', 'Blade Runner Black Out 2022', null],
    ['Anime', 'Anime', null]
  ])('%s -> %s', (folder, title, year) => {
    expect(seriesNameFromFolder(folder)).toEqual({ title, year })
  })

  it('keeps the original name when nothing would be left', () => {
    expect(seriesNameFromFolder('[1080p]').title).toBe('[1080p]')
  })

  it('builds the Jellyfin "Series Name (year)" folder label', () => {
    expect(seriesFolderLabel({ title: 'Dandadan', year: 2024 })).toBe('Dandadan (2024)')
    expect(seriesFolderLabel({ title: 'Fool Night', year: null })).toBe('Fool Night')
  })
})
