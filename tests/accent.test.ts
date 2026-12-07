import { describe, expect, it } from 'vitest'
import { accentFromHex } from '../src/renderer/src/lib/accent'

describe('accent derived from the AniList cover colour', () => {
  it('keeps the hue and lifts dark colours to a readable lightness', () => {
    expect(accentFromHex('#1a3a6b').accent).toBe('hsl(216 61% 70%)')
  })

  it('falls back to the default accent for missing or malformed colours', () => {
    expect(accentFromHex(null)).toEqual(accentFromHex('#ff7a9a'))
    expect(accentFromHex('red; background:url(x)')).toEqual(accentFromHex('#ff7a9a'))
  })

  it('gives grey covers a gentle tint instead of a dull accent', () => {
    expect(accentFromHex('#808080').accent).toBe('hsl(0 20% 70%)')
  })
})
