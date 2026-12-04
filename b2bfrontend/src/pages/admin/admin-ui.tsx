import { useEffect, type ReactNode } from 'react'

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
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-brand">{eyebrow}</p>
        )}
        <h1 className="mt-2 font-accent text-3xl font-semibold tracking-tight text-ink md:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-muted">{description}</p>}
      </div>
      {actions}
    </div>
  )
}

export function AdminPanel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-2xl border border-ink/[0.06] bg-surface shadow-[0_1px_0_rgba(28,25,23,0.04)] ${className}`}>
      {children}
    </div>
  )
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
      className={`rounded-full border px-3.5 py-1.5 text-xs font-medium capitalize transition ${
        active
          ? 'border-ink bg-ink text-canvas'
          : 'border-ink/12 bg-surface text-ink-muted hover:border-ink/25 hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}

export function AdminStatus({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: 'bg-amber-50 text-amber-800 ring-amber-200/80',
    approved: 'bg-emerald-50 text-emerald-800 ring-emerald-200/80',
    rejected: 'bg-rose-50 text-rose-800 ring-rose-200/80',
    revoked: 'bg-stone-100 text-stone-700 ring-stone-200/80',
    unblocked: 'bg-sky-50 text-sky-800 ring-sky-200/80',
    new: 'bg-amber-50 text-amber-800 ring-amber-200/80',
    received: 'bg-emerald-50 text-emerald-800 ring-emerald-200/80',
    not_received: 'bg-rose-50 text-rose-800 ring-rose-200/80',
    closed: 'bg-stone-100 text-stone-700 ring-stone-200/80',
  }
  const labels: Record<string, string> = {
    not_received: 'Not received',
  }
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ring-1 ring-inset ${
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
    primary: 'bg-ink text-canvas hover:bg-ink/90',
    secondary: 'border border-ink/10 bg-surface text-ink hover:border-ink/20 hover:bg-canvas-warm',
    ghost: 'text-ink-muted hover:bg-ink/[0.04] hover:text-ink',
    danger: 'text-rose-700 hover:bg-rose-50',
    success: 'bg-brand text-white hover:bg-brand-dark',
  }
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center rounded-full px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${variants[variant]} ${className}`}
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
      <p className="text-sm text-ink-muted">{children}</p>
    </div>
  )
}

export function AdminInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`rounded-xl border border-ink/10 bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition placeholder:text-ink-faint focus:border-brand/40 focus:ring-2 focus:ring-brand/10 ${props.className ?? ''}`}
    />
  )
}

export function AdminTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={`min-h-24 rounded-xl border border-ink/10 bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition placeholder:text-ink-faint focus:border-brand/40 focus:ring-2 focus:ring-brand/10 ${props.className ?? ''}`}
    />
  )
}

export function AdminSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`rounded-xl border border-ink/10 bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-brand/40 focus:ring-2 focus:ring-brand/10 ${props.className ?? ''}`}
    />
  )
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
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-obsidian/50 p-4 sm:items-center">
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
        className="relative z-10 w-full max-w-md rounded-3xl border border-ink/10 bg-surface p-6 shadow-elevated"
      >
        <h2 id="admin-confirm-title" className="font-accent text-2xl font-semibold text-ink">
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
