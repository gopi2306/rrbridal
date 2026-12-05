import { Link } from 'react-router-dom'
import { FadeIn } from '@/components/ui/FadeIn'
import type { Breadcrumb } from '@/types'

interface PageHeroProps {
  title: string
  subtitle?: string
  breadcrumb?: Breadcrumb[]
}

export function PageHero({ title, subtitle, breadcrumb }: PageHeroProps) {
  return (
    <section className="relative overflow-hidden border-b border-outline/70 bg-canvas-warm">
      <div className="relative mx-auto max-w-container-max px-margin-mobile py-10 md:px-margin-desktop md:py-16">
        {breadcrumb && (
          <FadeIn>
            <nav className="mb-5 flex flex-wrap items-center gap-2 text-[13px] text-ink-muted">
              {breadcrumb.map((item, i) => (
                <span key={item.label} className="flex items-center gap-2">
                  {i > 0 && <span className="text-ink-faint">/</span>}
                  {item.href ? (
                    <Link to={item.href} className="transition-colors hover:text-brand">
                      {item.label}
                    </Link>
                  ) : (
                    <span className="font-medium text-ink">{item.label}</span>
                  )}
                </span>
              ))}
            </nav>
          </FadeIn>
        )}
        <FadeIn delay={0.05}>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl md:text-5xl">
            {title}
          </h1>
        </FadeIn>
        {subtitle && (
          <FadeIn delay={0.1}>
            <p className="mt-3 max-w-2xl text-base text-ink-muted md:text-lg">{subtitle}</p>
          </FadeIn>
        )}
      </div>
    </section>
  )
}
