import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { APP_VERSION } from '../lib/format'

export type NavItem = 'Início' | 'Prévia' | 'Plano' | 'Relatórios' | 'Configurações'

/** Each page gets an index and a kanji used as its watermark. */
export const pageMeta: Record<NavItem, { index: string; kanji: string; reading: string }> = {
  'Início': { index: '01', kanji: '始', reading: 'hajime' },
  'Prévia': { index: '02', kanji: '見', reading: 'miru' },
  'Plano': { index: '03', kanji: '計', reading: 'keikaku' },
  'Relatórios': { index: '04', kanji: '録', reading: 'kiroku' },
  'Configurações': { index: '05', kanji: '設', reading: 'settei' }
}

const navItems = Object.keys(pageMeta) as NavItem[]

export function HankoMark({ size = 40 }: { size?: number }) {
  return <span className="hanko" style={{ width: size, height: size, fontSize: size * 0.62 }} aria-hidden="true">影</span>
}

export function Sidebar({ active, counts, onNavigate }: { active: NavItem; counts: Partial<Record<NavItem, number>>; onNavigate: (item: NavItem) => void }) {
  return (
    <aside className="sidebar">
      <div className="brand-block">
        <HankoMark />
        <div className="brand-copy">
          <div className="brand-title">KageShelf</div>
          <div className="brand-version">影の棚 · para Jellyfin</div>
        </div>
      </div>

      <nav className="side-nav" aria-label="Navegação principal">
        {navItems.map((item) => (
          <button key={item} className={`nav-item ${active === item ? 'active' : ''}`} aria-current={active === item ? 'page' : undefined} onClick={() => onNavigate(item)}>
            <span className="nav-index">{pageMeta[item].index}</span>
            <span className="nav-label-text">{item}</span>
            {counts[item] !== undefined && <span className="nav-count">{counts[item]}</span>}
          </button>
        ))}
      </nav>

      <div className="sidebar-spacer" />
      <div className="sidebar-safety">
        <div className="safety-icon"><Check size={13} strokeWidth={2.4} aria-hidden="true" /></div>
        <div>
          <strong>Modo seguro</strong>
          <p>A origem nunca é alterada. Cópias exigem aprovação e confirmação.</p>
        </div>
      </div>
      <div className="sidebar-footer">
        <span className="online-dot" /> v{APP_VERSION} · local
      </div>
    </aside>
  )
}

export function PageHeading({ page, eyebrow, title, description, aside }: { page: NavItem; eyebrow: string; title: string; description: ReactNode; aside?: ReactNode }) {
  const meta = pageMeta[page]
  return (
    <div className="page-heading">
      <span className="page-kanji" aria-hidden="true">{meta.kanji}</span>
      <div>
        <div className="eyebrow"><span>{meta.index}</span>{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {aside}
    </div>
  )
}

export type WorkflowStep = 'source' | 'preview' | 'plan' | 'copy'

const workflowSteps: Array<{ key: WorkflowStep; label: string }> = [
  { key: 'source', label: 'Origem' },
  { key: 'preview', label: 'Revisão' },
  { key: 'plan', label: 'Plano aprovado' },
  { key: 'copy', label: 'Cópia' }
]

/** Compact progress indicator for the four-step organization workflow. */
export function WorkflowStepper({ completed, current }: { completed: Set<WorkflowStep>; current: WorkflowStep }) {
  return (
    <ol className="workflow" aria-label="Progresso da organização">
      {workflowSteps.map((step, index) => {
        const state = completed.has(step.key) ? 'done' : step.key === current ? 'current' : 'todo'
        return (
          <li key={step.key} className={`workflow-step workflow-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="workflow-index">{state === 'done' ? <Check size={11} strokeWidth={2.4} aria-hidden="true" /> : index + 1}</span>
            {step.label}
          </li>
        )
      })}
    </ol>
  )
}
