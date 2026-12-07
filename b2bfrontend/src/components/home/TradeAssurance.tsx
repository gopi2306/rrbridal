import { Link } from 'react-router-dom'
import { useSiteContent } from '@/context/SiteContentContext'
import { FadeIn, Stagger, StaggerItem } from '@/components/ui/FadeIn'
import { CountUp } from '@/components/ui/CountUp'

const VALUE_ICONS = [
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M7 7v11a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V7M9 7l1.5-3h3L15 7" />
  </svg>,
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="m12 3 2.1 5.4H20l-4.4 3.3 1.7 5.3L12 14.4 6.7 17l1.7-5.3L4 8.4h5.9L12 3Z" />
  </svg>,
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M5 7h14v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7Zm5 5h4m-4 4h4" />
  </svg>,
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 11.5c2.2-1.8 4.4-2.7 6.5-2.7 1.6 0 3 .5 4.3 1.3M14 16.5c1.4-.9 3-1.3 4.7-1.3 1.2 0 2.4.3 3.8.9" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 20.5c-2.8-2.1-5.5-4.8-5.5-8.4A3.5 3.5 0 0 1 12 8.8a3.5 3.5 0 0 1 5.5 3.3c0 1.4-.5 2.7-1.3 3.9" />
  </svg>,
] as const

function splitSlogan(slogan: string) {
  const marker = ' to '
  if (!slogan.includes(marker)) return { lead: slogan, accent: '' }
  const [lead, ...rest] = slogan.split(marker)
  return { lead: `${lead}${marker}`, accent: rest.join(marker) }
}

export function TradeAssurance() {
  const { branding, about } = useSiteContent()
  const { lead, accent } = splitSlogan(branding.slogan)

  return (
    <section className="px-margin-mobile py-10 md:px-margin-desktop md:py-16">
      <FadeIn className="mx-auto max-w-container-max overflow-hidden rounded-[2rem] bg-canvas-warm">
        <div className="grid lg:grid-cols-[1.15fr_0.85fr]">
          <div className="flex flex-col justify-center px-6 py-10 sm:px-10 md:px-14 md:py-16">
            <p className="label-caps flex items-center gap-2 text-brand">
              <span className="h-px w-6 bg-brand" aria-hidden />
              Our promise
            </p>
            <h2 className="mt-5 max-w-xl font-accent text-[clamp(2.4rem,5vw,4.25rem)] font-medium leading-[1.05] tracking-tight text-ink">
              {lead}
              {accent ? <span className="italic text-brand">{accent}</span> : null}
            </h2>
            <p className="mt-5 max-w-lg text-sm leading-relaxed text-ink-muted md:text-base">
              {about.mission}
            </p>
            <div className="mt-8">
              <Link
                to="/about"
                className="label-caps inline-flex items-center gap-2 rounded-full bg-ink px-7 py-4 text-[11px] text-white transition-colors hover:bg-brand"
              >
                Learn about {branding.name}
                <span aria-hidden>→</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 border-t border-outline/60 lg:border-l lg:border-t-0">
            {about.highlights.map((item, i) => (
              <div
                key={item.title}
                className={`flex flex-col justify-center px-5 py-8 sm:px-8 sm:py-10 ${
                  i % 2 === 0 ? 'border-r border-outline/60' : ''
                } ${i < 2 ? 'border-b border-outline/60' : ''}`}
              >
                <p className="font-accent text-4xl font-medium tabular-nums tracking-tight text-ink sm:text-5xl">
                  <CountUp value={item.title} />
                </p>
                <p className="mt-2 text-sm text-ink-muted">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-outline/60 px-6 py-8 sm:px-10 md:px-14 md:py-10">
          <p className="text-sm text-ink-muted">
            Factory-direct wholesale from{' '}
            <span className="font-medium text-ink">{branding.locationNote}</span>
            {' '}— quality checked, bulk-ready, trade-first.
          </p>
        </div>
      </FadeIn>

      <Stagger className="mx-auto mt-5 grid max-w-container-max gap-3 sm:grid-cols-2 lg:mt-6 lg:grid-cols-4 lg:gap-4">
        {about.values.map((value, i) => (
          <StaggerItem key={value.title}>
            <article className="h-full rounded-[1.5rem] bg-canvas-warm px-5 py-6 transition-colors duration-300 hover:bg-brand-soft/60 sm:px-6 sm:py-7">
              <span
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-brand shadow-soft"
                aria-hidden
              >
                {VALUE_ICONS[i % VALUE_ICONS.length]}
              </span>
              <h3 className="mt-5 text-base font-semibold text-ink">{value.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{value.desc}</p>
            </article>
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  )
}
