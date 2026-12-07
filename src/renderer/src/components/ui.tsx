import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, CircleSlash, HelpCircle, XCircle } from 'lucide-react'
import type { PreviewRow } from '../../../shared/types'
import { percent } from '../lib/format'

type AlertTone = 'error' | 'info' | 'success'

export function Alert({ tone, title, children, onClose }: { tone: AlertTone; title?: string; children: ReactNode; onClose?: () => void }) {
  const className = tone === 'success' ? 'ok' : tone
  return (
    <div className={`infobar infobar-${className}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div className="infobar-text">{title && <b>{title}: </b>}{children}</div>
      {onClose && <button className="infobar-close" onClick={onClose} aria-label="Fechar aviso">×</button>}
    </div>
  )
}

export function ProgressBar({ done, total, label }: { done: number; total: number; label: string }) {
  const value = percent(done, total)
  return (
    <div className="progress" title={`${Math.floor(value)}%`}>
      <div className="progress-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
        <span style={{ width: `${value}%` }} />
      </div>
      <span className="progress-value">{Math.floor(value)}%</span>
    </div>
  )
}

export function confidenceLabel(row: PreviewRow): string {
  if (row.manuallyCorrected) return 'Manual'
  if (!row.confidence) return '—'
  return row.confidence === 'alta' ? 'Alta' : row.confidence === 'média' ? 'Média' : 'Baixa'
}

export function RowStatusBadge({ row }: { row: PreviewRow }) {
  const tone = row.status === 'identified' ? 'ok' : row.status === 'conflict' ? 'error' : row.status === 'excluded' ? 'off' : 'warn'
  const Icon = tone === 'ok' ? CheckCircle2 : tone === 'error' ? XCircle : tone === 'off' ? CircleSlash : row.status === 'ambiguous' ? HelpCircle : AlertTriangle
  return <span className={`state state-${tone}`}><Icon size={13} strokeWidth={2} aria-hidden="true" />{row.statusLabel}</span>
}

export interface ConfirmOptions {
  title: string
  body: ReactNode
  confirmLabel: string
  danger?: boolean
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void
}

/** Accessible in-app replacement for window.confirm(). */
export function useConfirm(): [ReactNode, (options: ConfirmOptions) => Promise<boolean>] {
  const [pending, setPending] = useState<PendingConfirm | null>(null)
  const confirmButton = useRef<HTMLButtonElement>(null)

  const ask = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...options, resolve })), [])
  const close = useCallback((value: boolean) => {
    setPending((current) => {
      current?.resolve(value)
      return null
    })
  }, [])

  useEffect(() => {
    if (!pending) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    confirmButton.current?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(false) }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previouslyFocused?.focus?.()
    }
  }, [pending, close])

  const element = pending ? (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(false) }}>
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 id="confirm-title">{pending.title}</h2>
        <div className="modal-body">{pending.body}</div>
        <div className="modal-actions">
          <button className="button button-secondary" onClick={() => close(false)}>Cancelar</button>
          <button ref={confirmButton} className={`button ${pending.danger ? 'button-danger' : 'button-primary'}`} onClick={() => close(true)}>{pending.confirmLabel}</button>
        </div>
      </div>
    </div>
  ) : null

  return [element, ask]
}
