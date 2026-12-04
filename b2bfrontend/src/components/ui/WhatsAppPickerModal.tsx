import { getEnabledWhatsAppNumbers, type WhatsAppNumberOption } from '@/lib/site-contact'

type WhatsAppPickerModalProps = {
  open: boolean
  title?: string
  description?: string
  busy?: boolean
  onCancel: () => void
  onSelect: (option: WhatsAppNumberOption) => void
}

export function WhatsAppPickerModal({
  open,
  title = 'Choose WhatsApp number',
  description = 'Select which sales number should receive this enquiry.',
  busy = false,
  onCancel,
  onSelect,
}: WhatsAppPickerModalProps) {
  if (!open) return null
  const options = getEnabledWhatsAppNumbers()

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-obsidian/50 p-4 sm:items-center">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 cursor-default"
        disabled={busy}
        onClick={() => {
          if (!busy) onCancel()
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 w-full max-w-md rounded-3xl border border-ink/10 bg-surface p-6 shadow-elevated"
      >
        <h2 className="font-accent text-2xl font-semibold text-ink">{title}</h2>
        <p className="mt-2 text-sm text-ink-muted">{description}</p>
        <ul className="mt-5 space-y-2">
          {options.map((option) => (
            <li key={option.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onSelect(option)}
                className="flex w-full items-center justify-between rounded-2xl border border-ink/10 bg-canvas-warm/40 px-4 py-3 text-left transition hover:border-brand/40 hover:bg-brand/5 disabled:opacity-60"
              >
                <span>
                  <span className="block font-medium text-ink">{option.label}</span>
                  <span className="mt-0.5 block text-xs text-ink-faint">+{option.number}</span>
                </span>
                <span className="text-sm font-semibold text-[#25D366]">Chat</span>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="mt-5 w-full rounded-full border border-ink/10 px-4 py-2.5 text-sm font-medium text-ink-muted hover:bg-ink/[0.04] disabled:opacity-60"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
