import { Link } from 'react-router-dom'
import type { Breadcrumb } from '@/types'

interface BreadcrumbBarProps {
  items: Breadcrumb[]
}

export function BreadcrumbBar({ items }: BreadcrumbBarProps) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="border-b border-white/10 bg-black px-margin-mobile py-3.5 text-[13px] text-white/70 md:px-margin-desktop"
    >
      <div className="mx-auto flex max-w-container-max flex-wrap items-center gap-2">
        {items.map((item, i) => (
          <span key={`${item.label}-${i}`} className="flex items-center gap-2">
            {i > 0 && <span className="text-white/40">/</span>}
            {item.href ? (
              <Link to={item.href} className="transition-colors hover:text-white">
                {item.label}
              </Link>
            ) : (
              <span className="line-clamp-1 font-medium text-white">{item.label}</span>
            )}
          </span>
        ))}
      </div>
    </nav>
  )
}
