import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import type { PreviewRow } from '../../../shared/types'
import { percent } from '../lib/format'

type AlertTone = 'error' | 'info' | 'success'

export function Alert({ tone, title, children, onClose }: { tone: AlertTone; title?: string; children: ReactNode; onClose?: () => void }) {
  const Icon = tone === 'error' ? AlertTriangle : tone === 'success' ? CheckCircle2 : Info
  return (
    <div className={`alert alert-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span><Icon size={14} strokeWidth={1.9} aria-hidden="true" /></span>
      <div>{title && <strong>{title}</strong>}<p>{children}</p></div>
      {onClose && <button onClick={onClose} aria-label="Fechar aviso"><X size={14} strokeWidth={1.9} aria-hidden="true" /></button>}
    </div>
  )
}

export function ProgressBar({ done, total, label }: { done: number; total: number; label: string }) {
  const value = percent(done, total)
  return (
    <div className="progress">
      <div className="execution-progress-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
        <span style={{ width: `${value}%` }} />
      </div>
      <b>{Math.floor(value)}%</b>
    </div>
  )
}

export function ConfidenceBadge({ row }: { row: PreviewRow }) {
  if (row.manuallyCorrected) return <span className="confidence confidence-high">Manual</span>
  if (!row.confidence) return <span className="confidence confidence-na">—</span>
  const tone = row.confidence === 'alta' ? 'high' : row.confidence === 'média' ? 'medium' : 'low'
  const label = row.confidence === 'alta' ? 'Alta' : row.confidence === 'média' ? 'Média' : 'Baixa'
  return <span className={`confidence confidence-${tone}`}>{label}</span>
}

export function RowStatusBadge({ row }: { row: PreviewRow }) {
  const tone = row.status === 'identified' ? 'good' : row.status === 'conflict' ? 'conflict' : row.status === 'ambiguous' ? 'ambiguous' : row.status === 'excluded' ? 'excluded' : 'review'
  return <span className={`status status-${tone}`}><span className="status-dot" />{row.statusLabel}</span>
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
