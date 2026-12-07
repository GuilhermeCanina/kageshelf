/**
 * A row of book spines on a shelf: the visual signature of KageShelf.
 * Deterministic so it renders identically every time.
 */
interface Spine { w: number; h: number; tone: 'ink' | 'paper' | 'line' | 'shu' }

const spines: Spine[] = [
  { w: 14, h: 92, tone: 'ink' }, { w: 10, h: 104, tone: 'paper' }, { w: 18, h: 86, tone: 'ink' },
  { w: 12, h: 110, tone: 'line' }, { w: 16, h: 98, tone: 'shu' }, { w: 9, h: 80, tone: 'paper' },
  { w: 20, h: 106, tone: 'ink' }, { w: 11, h: 94, tone: 'line' }, { w: 15, h: 112, tone: 'paper' },
  { w: 13, h: 88, tone: 'ink' }, { w: 17, h: 100, tone: 'line' }
]

export function ShelfArt({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const gap = 3
  const items = compact ? spines.slice(2, 8) : spines
  const width = items.reduce((sum, spine) => sum + spine.w + gap, 0) + (compact ? 4 : 34)
  const height = 122
  let x = 2
  return (
    <svg className={`shelf-art ${className}`} viewBox={`0 0 ${width} ${height}`} role="presentation" aria-hidden="true">
      {items.map((spine, index) => {
        const y = height - 6 - spine.h
        const rect = (
          <g key={index} className={`spine spine-${spine.tone}`}>
            <rect x={x} y={y} width={spine.w} height={spine.h} rx={1.5} />
            <rect className="spine-band" x={x} y={y + 12} width={spine.w} height={2} />
            <rect className="spine-band" x={x} y={y + spine.h - 18} width={spine.w} height={1.5} />
          </g>
        )
        x += spine.w + gap
        return rect
      })}
      {!compact && (
        // One volume leaning against the others.
        <g className="spine spine-ink" transform={`rotate(-14 ${x + 2} ${height - 6})`}>
          <rect x={x + 2} y={height - 6 - 96} width={16} height={96} rx={1.5} />
          <rect className="spine-band" x={x + 2} y={height - 6 - 84} width={16} height={2} />
        </g>
      )}
      <rect className="shelf-board" x={0} y={height - 6} width={width} height={4} rx={1} />
    </svg>
  )
}
