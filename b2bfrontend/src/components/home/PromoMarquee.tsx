import { useSiteContent } from '@/context/SiteContentContext'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'

function MarqueeContent({ items }: { items: string[] }) {
  return (
    <>
      {items.map((item) => (
        <span key={item} className="flex shrink-0 items-center gap-8">
          <span>{item}</span>
          <span className="text-brand" aria-hidden>
            ✦
          </span>
        </span>
      ))}
    </>
  )
}

export function PromoMarquee() {
  const reduced = usePrefersReducedMotion()
  const { branding } = useSiteContent()
  const items = [
    branding.tagline,
    'MOQ from 4 pcs',
    branding.locationNote,
    'Factory-direct wholesale',
    'Daily new stock',
    'WhatsApp trade desk',
  ]

  return (
    <div className="overflow-hidden border-b border-outline bg-brand-soft">
      <div
        className={`flex w-max gap-8 px-margin-mobile py-2.5 md:px-margin-desktop ${reduced ? '' : 'marquee-track'}`}
      >
        <p className="label-caps flex shrink-0 items-center gap-8 text-[10px] text-maroon sm:text-xs">
          <MarqueeContent items={items} />
        </p>
        {!reduced && (
          <p className="label-caps flex shrink-0 items-center gap-8 text-[10px] text-maroon sm:text-xs" aria-hidden>
            <MarqueeContent items={items} />
          </p>
        )}
      </div>
    </div>
  )
}
