import { Check, ClipboardList, History, Home, Layers, List, Settings, type LucideIcon } from 'lucide-react'
import { APP_VERSION } from '../lib/format'

export type NavItem = 'Início' | 'Prévia' | 'Plano' | 'Relatórios' | 'Configurações'

const navItems: Array<{ label: NavItem; icon: LucideIcon }> = [
  { label: 'Início', icon: Home },
  { label: 'Prévia', icon: List },
  { label: 'Plano', icon: ClipboardList },
  { label: 'Relatórios', icon: History },
  { label: 'Configurações', icon: Settings }
]

export function Sidebar({ active, counts, onNavigate }: { active: NavItem; counts: Partial<Record<NavItem, number>>; onNavigate: (item: NavItem) => void }) {
  return (
    <aside className="sidebar">
      <div className="brand-block">
        <div className="brand-mark"><Layers size={23} strokeWidth={1.7} aria-hidden="true" /></div>
        <div className="brand-copy">
          <div className="brand-title">Kage<span>Shelf</span></div>
          <div className="brand-version">PARA JELLYFIN</div>
        </div>
      </div>

      <div className="nav-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Navegação principal">
        {navItems.map((item) => (
          <button key={item.label} className={`nav-item ${active === item.label ? 'active' : ''}`} aria-current={active === item.label ? 'page' : undefined} onClick={() => onNavigate(item.label)}>
            <span className="nav-glyph"><item.icon size={17} strokeWidth={1.8} aria-hidden="true" /></span>
            <span>{item.label}</span>
            {counts[item.label] !== undefined && <span className="nav-count">{counts[item.label]}</span>}
          </button>
        ))}
      </nav>

      <div className="sidebar-spacer" />
      <div className="sidebar-safety">
        <div className="safety-icon"><Check size={14} strokeWidth={2.2} aria-hidden="true" /></div>
        <div>
          <strong>Modo seguro</strong>
          <p>A origem nunca é alterada. Cópias exigem aprovação e confirmação.</p>
        </div>
      </div>
      <div className="sidebar-footer">
        <span className="online-dot" /> KageShelf {APP_VERSION}
      </div>
    </aside>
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
