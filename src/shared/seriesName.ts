/**
 * Turns a downloaded folder name into the series title Jellyfin should see.
 *
 * Release folders such as "Fool.Night.S01.1080p.NF.WEB-DL.DUAL.DDP5.1.H.264-VARYG"
 * or "[SubsPlease] Sousou no Frieren (1080p)" carry season, quality, source and
 * group tags. Jellyfin matches series by the folder and file names, so those
 * tags must not leak into "Series Name (year)/Season 01/Series Name S01E01.mkv".
 */

export interface FolderSeriesName {
  title: string
  year: number | null
}

const RELEASE_TOKEN = new RegExp(
  '^(?:' + [
    's\\d{1,2}(?:e\\d{1,4}.*)?', // S01, S01E05
    's\\d{1,2}-s\\d{1,2}', // S01-S03
    'e\\d{1,4}(?:-e?\\d{1,4})?', // E01-E12
    '\\d{1,2}x\\d{1,4}', // 1x05
    '\\d{3,4}[pi]', // 1080p
    '[248]k', 'uhd', 'hdr\\d*', 'dv', 'sdr',
    'web(?:-?dl|-?rip)?', 'b[dr]-?rip', 'blu-?ray', 'bd(?:-?remux)?', 'remux', 'hdtv(?:rip)?', 'dvd(?:-?rip)?', 'tv-?rip',
    'nf', 'amzn', 'dsnp', 'hmax', 'atvp', 'cr', 'hidive', 'adn', 'funi',
    '[xh]\\.?26[45]', 'hevc', 'avc', 'av1', '10-?bits?', '8-?bits?', 'hi10p?',
    'aac(?:\\d(?:\\.\\d)?)?', 'ddp?(?:\\d(?:\\.\\d)?)?', 'e?ac-?3', 'flac', 'opus', 'dts(?:-?hd)?', 'truehd', 'atmos',
    'dual(?:-?audio)?', 'multi(?:-?subs?)?', 'dublado', 'legendado', 'dub', 'sub(?:bed)?', 'raw',
    'complete', 'completo', 'batch', 'proper', 'repack', 'uncensored', 'uncut'
  ].join('|') + ')$',
  'i'
)

/** Matches a tag, also when the release group is glued on ("x264-VARYG"). */
function isReleaseToken(word: string): boolean {
  const bare = word.replace(/^[-–]+|[-–]+$/g, '')
  return RELEASE_TOKEN.test(bare) || RELEASE_TOKEN.test(bare.replace(/-[^-]+$/, ''))
}

/** "Season 1", "Temporada 02", "2nd Season" start the season part of a name. */
const SEASON_WORDS = /^(?:season|temporada|saison|staffel)$/i
const ORDINAL_SEASON = /^\d{1,2}(?:st|nd|rd|th)$/i

function stripBlocks(value: string): { text: string; year: number | null } {
  let year: number | null = null
  const text = value
    .replace(/\s*\[jellyfin\]\s*$/i, '')
    .replace(/[([{【「]([^)\]}】」]*)[)\]}】」]/g, (_block, inner: string) => {
      const yearMatch = inner.trim().match(/^(19\d{2}|20\d{2})$/)
      if (yearMatch && year === null) year = Number(yearMatch[1])
      return ' '
    })
  return { text, year }
}

/** Dots and underscores separate words only in release-style names without spaces. */
function splitWords(value: string): string[] {
  const trimmed = value.trim()
  const releaseStyle = !/\s/.test(trimmed) && /[._]/.test(trimmed)
  const spaced = releaseStyle ? trimmed.replace(/[._]+/g, ' ') : trimmed.replace(/_+/g, ' ')
  return spaced.split(/\s+/).filter(Boolean)
}

export function seriesNameFromFolder(folderName: string): FolderSeriesName {
  const original = folderName.trim()
  const { text, year: blockYear } = stripBlocks(original)
  let words = splitWords(text)
  let year = blockYear

  let cut = words.length
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index]
    // "Fool Night - S01" or "Title - 1080p": a dangling dash belongs to the tags.
    const bare = word.replace(/^[-–]+|[-–]+$/g, '')
    const next = words[index + 1] ?? ''
    // A bare year only ends the title when release tags follow it ("Title.2024.1080p").
    if (index > 0 && /^(19\d{2}|20\d{2})$/.test(bare) && words.slice(index + 1).some(isReleaseToken)) {
      if (year === null) year = Number(bare)
      cut = index
      break
    }
    if (index > 0 && isReleaseToken(bare)) { cut = index; break }
    if (index > 0 && SEASON_WORDS.test(bare) && /^\d{1,2}$/.test(next)) { cut = index; break }
    if (index > 0 && ORDINAL_SEASON.test(bare) && /^season$/i.test(next)) { cut = index; break }
  }
  words = words.slice(0, cut)

  // Leftover separators such as "Title -" after cutting the tags.
  while (words.length > 0 && /^[-–:|,+]+$/.test(words[words.length - 1])) words.pop()
  const title = words.join(' ').replace(/[-–\s]+$/g, '').trim()

  return { title: title || original, year }
}

/** Folder label in Jellyfin's recommended "Series Name (year)" form. */
export function seriesFolderLabel(name: FolderSeriesName): string {
  return name.year === null ? name.title : `${name.title} (${name.year})`
}
