import { Link } from 'react-router-dom'
import type { Breadcrumb } from '@/types'

interface BreadcrumbBarProps {
  items: Breadcrumb[]
}

export function BreadcrumbBar({ items }: BreadcrumbBarProps) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="border-b border-outline/70 bg-white px-margin-mobile py-3.5 text-[13px] text-ink-muted md:px-margin-desktop"
    >
      <div className="mx-auto flex max-w-container-max flex-wrap items-center gap-2">
        {items.map((item, i) => (
          <span key={`${item.label}-${i}`} className="flex items-center gap-2">
            {i > 0 && <span className="text-ink-faint">/</span>}
            {item.href ? (
              <Link to={item.href} className="transition-colors hover:text-brand">
                {item.label}
              </Link>
            ) : (
              <span className="line-clamp-1 font-medium text-ink">{item.label}</span>
            )}
          </span>
        ))}
      </div>
    </nav>
  )
}
