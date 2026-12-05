import { useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog } from '@/context/CatalogContext'
import { categories as staticCategories } from '@/lib/data'

const PILL_TONES = [
  'bg-[#f6d6e2]',
  'bg-[#e6b84f]',
  'bg-[#ecdad6]',
  'bg-[#9a7355]',
  'bg-[#cfe3d6]',
  'bg-[#d9d2ee]',
] as const

/** Dark tones need light text. */
const LIGHT_TEXT_TONES = new Set<string>(['bg-[#9a7355]'])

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

/** Shows every category as a rounded pill right below the hero banner. */
export function CategoryPills() {
  const { categories: liveCategories } = useCatalog()
  const scrollRef = useRef<HTMLDivElement>(null)

  const items = useMemo<PillCategory[]>(() => {
    if (liveCategories.length === 0) {
      return staticCategories.map((c) => ({ id: c.id, title: c.title, href: c.href, image: c.image }))
    }
    return liveCategories.map((category, index) => {
      const match = staticCategories.find((c) => c.id === category.key)
      return {
        id: category.key,
        title: category.name,
        href: `/${category.key}`,
        image: match?.image ?? staticCategories[index % staticCategories.length].image,
      }
    })
  }, [liveCategories])

  if (items.length === 0) return null

  const scroll = (dir: -1 | 1) => {
    scrollRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' })
  }

  return (
    <section className="bg-white py-6 md:py-8" aria-label="Shop by category">
      <div className="relative mx-auto max-w-container-max px-margin-mobile md:px-margin-desktop">
        <div
          ref={scrollRef}
          className="hide-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto py-2 md:gap-4"
        >
          {items.map((cat, index) => {
            const tone = PILL_TONES[index % PILL_TONES.length]
            const light = LIGHT_TEXT_TONES.has(tone)
            return (
              <Link
                key={cat.id}
                to={cat.href}
                className={`group relative flex h-24 w-[240px] shrink-0 snap-start items-center overflow-hidden rounded-full pl-6 pr-24 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md md:h-28 md:w-[280px] md:pl-8 md:pr-28 ${tone}`}
              >
                <span
                  className={`line-clamp-2 text-sm font-semibold leading-snug md:text-[15px] ${
                    light ? 'text-white' : 'text-ink'
                  }`}
                >
                  {cat.title}
                </span>
                <img
                  src={cat.image}
                  alt=""
                  loading="lazy"
                  className="absolute inset-y-0 right-0 h-full w-24 object-cover object-top transition-transform duration-500 group-hover:scale-105 md:w-28"
                  style={{ maskImage: 'linear-gradient(to right, transparent 0%, #000 35%)' }}
                />
              </Link>
            )
          })}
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
