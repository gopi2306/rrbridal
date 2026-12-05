import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** The fixed header area in the admin layout; page headers are portaled into it. */
export const AdminHeaderSlotContext = createContext<HTMLElement | null>(null)

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
}) {
  const slot = useContext(AdminHeaderSlotContext)
  const header = (
    <div
      className={`flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between ${
        slot ? 'mx-auto w-full max-w-6xl' : 'mb-8'
      }`}
    >
      <div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {eyebrow && (
            <p className="inline-flex shrink-0 items-center gap-2 rounded-full border border-ink/5 bg-white px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-brand shadow-[0_2px_8px_-2px_rgba(21,18,42,0.1)]">
              <span className="h-1.5 w-1.5 rounded-full bg-brand" />
              {eyebrow}
            </p>
          )}
          <h1 className="font-accent text-3xl font-bold tracking-tight text-ink md:text-4xl">{title}</h1>
        </div>
        {description && <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-muted">{description}</p>}
      </div>
      {actions}
    </div>
  )
  return slot ? createPortal(header, slot) : header
}

export function AdminPanel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`glass overflow-hidden rounded-3xl ${className}`}>{children}</div>
}

export function AdminFilterBar({ children }: { children: ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-center gap-2">{children}</div>
}

export function AdminChip({
  active,
  onClick,
  children,
}: {
  active?: boolean
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
        active
          ? 'border-brand bg-brand text-white shadow-[0_8px_18px_-8px_rgba(236,42,147,0.6)]'
          : 'border-ink/10 bg-white text-ink-muted shadow-[0_2px_8px_-2px_rgba(21,18,42,0.1)] hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}

export function AdminStatus({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: 'bg-gradient-to-b from-amber-50 to-amber-100/70 text-amber-800 ring-amber-200/80',
    approved: 'bg-gradient-to-b from-emerald-50 to-emerald-100/70 text-emerald-800 ring-emerald-200/80',
    rejected: 'bg-gradient-to-b from-rose-50 to-rose-100/70 text-rose-800 ring-rose-200/80',
    revoked: 'bg-gradient-to-b from-stone-50 to-stone-100 text-stone-700 ring-stone-200/80',
    unblocked: 'bg-gradient-to-b from-sky-50 to-sky-100/70 text-sky-800 ring-sky-200/80',
    new: 'bg-gradient-to-b from-amber-50 to-amber-100/70 text-amber-800 ring-amber-200/80',
    received: 'bg-gradient-to-b from-emerald-50 to-emerald-100/70 text-emerald-800 ring-emerald-200/80',
    not_received: 'bg-gradient-to-b from-rose-50 to-rose-100/70 text-rose-800 ring-rose-200/80',
    closed: 'bg-gradient-to-b from-stone-50 to-stone-100 text-stone-700 ring-stone-200/80',
  }
  const labels: Record<string, string> = {
    not_received: 'Not received',
  }
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] ring-1 ring-inset ${
        styles[status] ?? 'bg-canvas-warm text-ink-muted ring-ink/10'
      }`}
    >
      {labels[status] ?? status.replaceAll('_', ' ')}
    </span>
  )
}

export function AdminButton({
  children,
  onClick,
  disabled,
  variant = 'secondary',
  type = 'button',
  className = '',
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
  type?: 'button' | 'submit' | 'reset'
  className?: string
}) {
  const variants = {
    primary: 'btn-gloss btn-gloss-dark',
    secondary: 'btn-glass text-ink',
    ghost: 'text-ink-muted hover:bg-white/70 hover:text-ink',
    danger: 'text-rose-700 hover:bg-rose-50/80',
    success: 'btn-gloss',
  }
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center rounded-full px-3.5 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  )
}

export function AdminScrollBody({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`max-h-[min(45rem,70vh)] overflow-y-auto overscroll-contain ${className}`}>
      {children}
    </div>
  )
}

export function AdminEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="px-6 py-16 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
        </svg>
      </div>
      <p className="text-sm text-ink-muted">{children}</p>
    </div>
  )
}

const FIELD =
  'rounded-xl border border-ink/10 bg-white px-3.5 py-2.5 text-sm text-ink shadow-[0_2px_8px_-4px_rgba(21,18,42,0.12)] outline-none transition placeholder:text-ink-faint focus:border-brand/40 focus:bg-white focus:ring-2 focus:ring-brand/20'

export function AdminInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${FIELD} ${props.className ?? ''}`} />
}

export function AdminTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`min-h-24 ${FIELD} ${props.className ?? ''}`} />
}

export function AdminSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${FIELD} ${props.className ?? ''}`} />
}

export function AdminConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmVariant = 'primary',
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  confirmVariant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, busy, onCancel])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-obsidian/45 p-4 backdrop-blur-sm sm:items-center">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 cursor-default"
        disabled={busy}
        onClick={() => {
          if (!busy) onCancel()
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-confirm-title"
        className="glass-strong relative z-10 w-full max-w-md rounded-3xl p-6"
      >
        <h2 id="admin-confirm-title" className="font-accent text-2xl font-bold text-ink">
          {title}
        </h2>
        {description && <div className="mt-2 text-sm leading-relaxed text-ink-muted">{description}</div>}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <AdminButton disabled={busy} onClick={onCancel} variant="secondary">
            {cancelLabel}
          </AdminButton>
          <AdminButton disabled={busy} onClick={onConfirm} variant={confirmVariant}>
            {busy ? 'Working…' : confirmLabel}
          </AdminButton>
        </div>
      </div>
    </div>
  )
}
