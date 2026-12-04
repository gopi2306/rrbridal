import { useEffect, useState } from 'react'
import { clampQuantity, parseQuantityDraft } from '@/lib/quantity'

interface QuantityInputProps {
  min: number
  max: number
  value: number
  onChange: (value: number) => void
  id?: string
  className?: string
  'aria-label'?: string
}

export function QuantityInput({
  min,
  max,
  value,
  onChange,
  id,
  className = 'w-24 rounded-xl border border-ink/10 bg-surface px-3 py-2 text-sm text-ink',
  'aria-label': ariaLabel,
}: QuantityInputProps) {
  const hi = Math.max(min, max)
  const [draft, setDraft] = useState<string | null>(null)

  useEffect(() => {
    setDraft(null)
  }, [value])

  const commit = (raw: string) => {
    const parsed = parseQuantityDraft(raw)
    const next = clampQuantity(parsed ?? min, min, hi)
    setDraft(null)
    if (next !== value) onChange(next)
  }

  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={hi}
      step={1}
      aria-label={ariaLabel}
      value={draft ?? String(value)}
      onChange={(event) => {
        const raw = event.target.value
        setDraft(raw)
        const parsed = parseQuantityDraft(raw)
        if (parsed == null) return
        if (parsed >= min && parsed <= hi) {
          const next = Math.round(parsed)
          if (next !== value) onChange(next)
          else setDraft(null)
        }
      }}
      onBlur={(event) => commit(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
      className={className}
    />
  )
}
