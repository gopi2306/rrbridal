import { useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog } from '@/context/CatalogContext'
import { categories as staticCategories, getCategoryImage } from '@/lib/data'

interface PillCategory {
  id: string
  title: string
  href: string
  image: string
}

function ChevronIcon({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d={dir === 'left' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
    </svg>
  )
}

/** Shows every category as a compact banner tile right below the hero. */
export function CategoryPills() {
  const { categories: liveCategories } = useCatalog()
  const scrollRef = useRef<HTMLDivElement>(null)

  const items = useMemo<PillCategory[]>(() => {
    // Always show the curated banner set so empty categories still appear.
    const fromStatic = staticCategories.map((c) => ({
      id: c.id,
      title: c.title,
      href: c.href,
      image: c.image,
    }))
    const extras = liveCategories
      .filter((category) => !staticCategories.some((c) => c.id === category.key))
      .map((category, index) => ({
        id: category.key,
        title: category.name,
        href: `/${category.key}`,
        image: getCategoryImage(category.key, index),
      }))
    return [...fromStatic, ...extras]
  }, [liveCategories])

  if (items.length === 0) return null

  const scroll = (dir: -1 | 1) => {
    scrollRef.current?.scrollBy({ left: dir * 280, behavior: 'smooth' })
  }

  return (
    <section className="bg-white py-5 md:py-7" aria-label="Shop by category">
      <div className="relative mx-auto max-w-container-max px-margin-mobile md:px-margin-desktop">
        <div
          ref={scrollRef}
          className="hide-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto py-1 md:gap-4"
        >
          {items.map((cat) => (
            <Link
              key={cat.id}
              to={cat.href}
              className="group relative block h-[112px] w-[255px] shrink-0 snap-start transition-transform duration-300 hover:-translate-y-0.5 md:h-[132px] md:w-[300px]"
            >
              <img
                src={cat.image}
                alt={cat.title}
                loading="lazy"
                className="h-full w-full object-contain object-center drop-shadow-sm transition-transform duration-500 group-hover:scale-[1.04]"
              />
              <span className="sr-only">{cat.title}</span>
            </Link>
          ))}
        </div>

        <button
          type="button"
          onClick={() => scroll(-1)}
          aria-label="Scroll categories left"
          className="absolute left-1 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-outline bg-white text-ink shadow-md transition-colors hover:text-brand md:flex"
        >
          <ChevronIcon dir="left" />
        </button>
        <button
          type="button"
          onClick={() => scroll(1)}
          aria-label="Scroll categories right"
          className="absolute right-1 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-outline bg-white text-ink shadow-md transition-colors hover:text-brand md:flex"
        >
          <ChevronIcon dir="right" />
        </button>
      </div>
    </section>
  )
}
