/**
 * Turns an AniList cover colour into an accent that stays readable on the
 * dark interface: hue is kept, saturation and lightness are clamped.
 */
export interface Accent {
  accent: string
  soft: string
  line: string
}

export const DEFAULT_ACCENT_HEX = '#ff7a9a'

function hexToHsl(hex: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!match) return null
  const [r, g, b] = match.slice(1).map((part) => parseInt(part, 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

export function accentFromHex(hex: string | null | undefined): Accent {
  const hsl = hexToHsl(hex ?? '') ?? hexToHsl(DEFAULT_ACCENT_HEX)!
  const [h, s] = hsl
  // Near-grey covers would give a dull accent; fall back to a gentle tint.
  const saturation = s < 0.18 ? 0.2 : Math.min(0.9, Math.max(0.55, s))
  const lightness = 0.7
  const hue = Math.round(h)
  return {
    accent: `hsl(${hue} ${Math.round(saturation * 100)}% ${Math.round(lightness * 100)}%)`,
    soft: `hsl(${hue} ${Math.round(saturation * 100)}% ${Math.round(lightness * 100)}% / 0.14)`,
    line: `hsl(${hue} ${Math.round(saturation * 100)}% ${Math.round(lightness * 100)}% / 0.4)`
  }
}
