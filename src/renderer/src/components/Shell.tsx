import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardList, FolderOpen, History, Info, LogOut, Settings, X, XCircle } from 'lucide-react'
import { APP_VERSION } from '../lib/format'

export type NavItem = 'Arquivos' | 'Plano' | 'Histórico' | 'Configurações'

const navIcons: Record<NavItem, typeof FolderOpen> = {
  'Arquivos': FolderOpen,
  'Plano': ClipboardList,
  'Histórico': History,
  'Configurações': Settings
}

function NavButton({ item, active, count, onNavigate }: { item: NavItem; active: boolean; count?: number; onNavigate: (item: NavItem) => void }) {
  const Icon = navIcons[item]
  return (
    <button className={`nav-item ${active ? 'nav-item-active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => onNavigate(item)}>
      <Icon size={16} strokeWidth={2} aria-hidden="true" />
      <span>{item}</span>
      {count !== undefined && <span className="nav-count">{count}</span>}
    </button>
  )
}

export function Sidebar({ active, counts, onNavigate }: { active: NavItem; counts: Partial<Record<NavItem, number>>; onNavigate: (item: NavItem) => void }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">K</span>
        <span className="brand-name">KageShelf</span>
      </div>
      <nav className="nav" aria-label="Seções">
        {(['Arquivos', 'Plano', 'Histórico'] as NavItem[]).map((item) => (
          <NavButton key={item} item={item} active={active === item} count={counts[item]} onNavigate={onNavigate} />
        ))}
      </nav>
      <div className="sidebar-bottom">
        <NavButton item="Configurações" active={active === 'Configurações'} onNavigate={onNavigate} />
        {document.documentElement.dataset.mode === 'web' && (
          <form method="post" action="/logout">
            <button className="nav-item" type="submit">
              <LogOut size={16} strokeWidth={2} aria-hidden="true" />
              <span>Sair</span>
            </button>
          </form>
        )}
        <span className="sidebar-version">v{APP_VERSION}</span>
      </div>
    </aside>
  )
}

export function PageHeader({ title, meta, children }: { title: string; meta?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        <h1>{title}</h1>
        {meta && <p>{meta}</p>}
      </div>
      {children && <div className="page-header-actions">{children}</div>}
    </header>
  )
}

type BannerTone = 'info' | 'warn' | 'error' | 'ok'
const bannerIcons: Record<BannerTone, typeof Info> = { info: Info, warn: AlertTriangle, error: XCircle, ok: CheckCircle2 }

/** Inline message with an optional action, shown above the content. */
export function InfoBar({ tone = 'info', children, action, onClose }: { tone?: BannerTone; children: ReactNode; action?: ReactNode; onClose?: () => void }) {
  const Icon = bannerIcons[tone]
  return (
    <div className={`banner banner-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={16} strokeWidth={2} aria-hidden="true" />
      <div className="banner-text">{children}</div>
      {action}
      {onClose && <button className="icon-button" onClick={onClose} aria-label="Fechar aviso"><X size={14} aria-hidden="true" /></button>}
    </div>
  )
}

/** Centered message used when a pane has nothing to show yet. */
export function EmptyPane({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-pane">
      {icon && <div className="empty-icon">{icon}</div>}
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}
