import type { ReactNode } from 'react'

export type NavItem = 'Arquivos' | 'Plano' | 'Histórico' | 'Configurações'

const navItems: NavItem[] = ['Arquivos', 'Plano', 'Histórico', 'Configurações']

export function TabBar({ active, counts, onNavigate }: { active: NavItem; counts: Partial<Record<NavItem, number>>; onNavigate: (item: NavItem) => void }) {
  return (
    <nav className="tabbar" aria-label="Seções">
      {navItems.map((item) => (
        <button key={item} className={`tab ${active === item ? 'tab-active' : ''}`} aria-current={active === item ? 'page' : undefined} onClick={() => onNavigate(item)}>
          {item}
          {counts[item] !== undefined && <span className="tab-count">{counts[item]}</span>}
        </button>
      ))}
    </nav>
  )
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="toolbar">{children}</div>
}

export function StatusBar({ children }: { children: ReactNode }) {
  return <footer className="statusbar">{children}</footer>
}

/** Thin message strip shown under the toolbar. */
export function InfoBar({ tone = 'info', children, action, onClose }: { tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode; action?: ReactNode; onClose?: () => void }) {
  return (
    <div className={`infobar infobar-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div className="infobar-text">{children}</div>
      {action}
      {onClose && <button className="infobar-close" onClick={onClose} aria-label="Fechar aviso">×</button>}
    </div>
  )
}

/** Centered message used when a pane has nothing to show yet. */
export function EmptyPane({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-pane">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}
