import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'whatsapp' | 'outline'

interface ButtonProps {
  children: ReactNode
  variant?: Variant
  href?: string
  to?: string
  onClick?: () => void
  className?: string
  external?: boolean
  disabled?: boolean
}

const variants: Record<Variant, string> = {
  primary: 'btn-gloss',
  secondary: 'btn-gloss btn-gloss-dark',
  ghost: 'btn-glass text-ink-muted hover:text-brand',
  whatsapp: 'btn-gloss btn-gloss-wa',
  outline: 'btn-glass text-ink hover:text-brand',
}

export function Button({
  children,
  variant = 'primary',
  href,
  to,
  onClick,
  className = '',
  external,
  disabled,
}: ButtonProps) {
  const base =
    'inline-flex cursor-pointer items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold tracking-tight transition duration-200 disabled:cursor-not-allowed disabled:opacity-50'

  const classes = `${base} ${variants[variant]} ${className}`

  if (to) {
    return (
      <Link to={to} className={classes}>
        {children}
      </Link>
    )
  }

  if (href) {
    return (
      <a
        href={href}
        className={classes}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener noreferrer' : undefined}
        onClick={onClick}
      >
        {children}
      </a>
    )
  }

  return (
    <button type="button" className={classes} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}
