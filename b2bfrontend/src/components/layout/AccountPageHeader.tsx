import { Link } from 'react-router-dom'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Crumb = { label: string; href?: string }

type AccountPageHeaderProps = {
  eyebrow: string
  title: string
  subtitle?: string
  breadcrumb: Crumb[]
  actions?: ReactNode
}

const ACTION_CLASS =
  'inline-flex items-center justify-center rounded-full border border-white/30 bg-transparent px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white transition-colors hover:border-white hover:bg-white/10'

export function AccountHeaderAction({
  to,
  children,
  ...props
}: { to?: string; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  if (to) {
    return (
      <Link to={to} className={ACTION_CLASS}>
        {children}
      </Link>
    )
  }
  return (
    <button type="button" className={ACTION_CLASS} {...props}>
      {children}
    </button>
  )
}

export function AccountPageHeader({
  eyebrow,
  title,
  subtitle,
  breadcrumb,
  actions,
}: AccountPageHeaderProps) {
  return (
    <section className="bg-obsidian">
      <div className="mx-auto max-w-container-max px-margin-mobile py-5 md:px-margin-desktop md:py-6">
        <nav className="flex flex-wrap items-center gap-2 text-[13px] text-white/45" aria-label="Breadcrumb">
          {breadcrumb.map((item, index) => (
            <span key={`${item.label}-${index}`} className="flex items-center gap-2">
              {index > 0 && <span aria-hidden>/</span>}
              {item.href ? (
                <Link to={item.href} className="transition-colors hover:text-white">
                  {item.label}
                </Link>
              ) : (
                <span className="text-white/80">{item.label}</span>
              )}
            </span>
          ))}
        </nav>

        <div className="mt-5 flex flex-col gap-4 sm:mt-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="label-caps text-brand">{eyebrow}</p>
            <h1 className="mt-2 font-accent text-[clamp(2rem,4vw,3rem)] font-medium leading-[0.95] tracking-tight text-white">
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/55">{subtitle}</p>
            ) : null}
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      </div>
    </section>
  )
}
